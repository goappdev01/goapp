import {randomUUID,randomBytes} from "node:crypto";
import {PrintDocumentSecurityStore} from "./document-security-store";
import type {PrintAccess,Tx} from "./store";
import {printDigest} from "./files";
import {PrintRuleError,selectedPrintPages,canonicalPrintJSON,acceptDocumentConfigurationSchema,acceptDocumentVisualSchema,acceptDocumentSetSchema,reviseImmediateDocumentsSchema,type OrderReview,type DocumentReview} from "@workspace/api-zod/go-print";
const fail=(code:string):never=>{throw new PrintRuleError(code);};
const stamp=(v:unknown)=>v instanceof Date?v.toISOString():v?String(v):null;
export class PrintReviewStore extends PrintDocumentSecurityStore{
 protected override async prepareImmediateReview(tx:Tx,business:string,order:string,documents:{id:string}[]){
  await tx.q("insert into go_print_private.order_reviews(business_id,order_id) values($1,$2)",[business,order]);
  for(const doc of documents)await tx.q("insert into go_print_private.document_review_versions(business_id,order_id,document_id) values($1,$2,$3)",[business,order,doc.id]);
 }
 protected override async afterImmediateSelection(tx:Tx,business:string,order:string,before:unknown[],after:unknown[]){
  const rows=before as {document_id:string;product_ids:string[]}[],next=after as typeof rows;
  const canonical=(v:typeof rows[number])=>canonicalPrintJSON({...v,product_ids:[...v.product_ids].sort()});
  const changed=next.filter(line=>{const old=rows.find(v=>v.document_id===line.document_id);return !old||canonical(old)!==canonical(line);});
  for(const line of changed.filter(line=>rows.some(old=>old.document_id===line.document_id)))await tx.q("update go_print_private.document_review_versions set revision=revision+1,fingerprint=null where business_id=$1 and document_id=$2",[business,line.document_id]);
  if(changed.length||before.length!==after.length)await tx.q("update go_print_private.order_reviews set accepted_hash=null,accepted_at=null,accepted_actor=null where business_id=$1 and order_id=$2",[business,order]);
 }
 protected async actor(tx:Tx,raw:Record<string,unknown>,access:PrintAccess){
  await this.authorize(tx,raw,access,"control");
  return {digest:printDigest(canonicalPrintJSON({business:raw.business_id,order:raw.id,identity:access.identity?.id??null,session:access.identity?null:access.upload_token})),id:access.identity?.id??null,kind:access.identity&&!access.identity.anonymous?"customer":"guest"};
 }
 protected async snapshot(tx:Tx,business:string,order:string,document:string){
  const meta=(await tx.q("select * from go_print_private.immediate_orders where business_id=$1 and order_id=$2",[business,order])).rows[0];
  const line=(meta?.lines as Record<string,unknown>[]|undefined)?.find(v=>v.document_id===document);if(!line)throw new PrintRuleError("PRINT_DOCUMENT_NOT_FOUND");
  const doc=(await tx.q("select * from public.print_documents where business_id=$1 and order_id=$2 and id=$3",[business,order,document])).rows[0];if(!doc)throw new PrintRuleError("PRINT_DOCUMENT_NOT_FOUND");
  const option=(await tx.q("select options from public.print_options where business_id=$1 and id=$2",[business,line.print_option_id])).rows[0];
  const products=((await tx.q("select products from go_print_private.operation_books where business_id=$1",[business])).rows[0]?.products??[]) as Record<string,unknown>[];
  const selected=(line.product_ids as string[]).map(id=>products.find(p=>p.id===id)).filter(Boolean).map(p=>({id:p!.id,name:p!.name,paper_type:p!.paper_type,grammage:p!.grammage,finish:p!.finish}));
  const frozen=meta.state==='submitted'?(await tx.q("select snapshot from go_print_private.document_acceptances where business_id=$1 and document_id=$2 and kind='configuration' order by accepted_at desc,id desc limit 1",[business,document])).rows[0]?.snapshot:undefined;
  const configuration=(frozen??{...line,product_ids:[...(line.product_ids as string[])].sort(),options:option?.options??{},products:selected}) as Record<string,unknown>;
  const fingerprint=printDigest(canonicalPrintJSON({configuration,source:doc.sha256}));
  let version=(await tx.q("select * from go_print_private.document_review_versions where business_id=$1 and document_id=$2 for update",[business,document])).rows[0];
  if(!version)version=(await tx.q("insert into go_print_private.document_review_versions(business_id,order_id,document_id,fingerprint) values($1,$2,$3,$4) returning *",[business,order,document,fingerprint])).rows[0];
  else if(version.fingerprint!==fingerprint){version=(await tx.q("update go_print_private.document_review_versions set revision=revision+case when fingerprint is null then 0 else 1 end,fingerprint=$3 where business_id=$1 and document_id=$2 returning *",[business,document,fingerprint])).rows[0];}
  const configuration_hash=printDigest(canonicalPrintJSON({fingerprint,revision:version.revision}));
  const security=await this.documentSecurityInTx(tx,business,order,document);
  return {doc,line,configuration,revision:Number(version.revision),configuration_hash,preview:{ready:security.ready,state:String(security.state),page_count:security.page_count??0,artifact_revision:security.artifact_id??null}};
 }
 protected async reviewTx(tx:Tx,business:string,order:string,access:PrintAccess,history=false):Promise<OrderReview>{
  const {raw}=await this.row(tx,business,order,true);await this.authorize(tx,raw,access,"read");
  const book=(await tx.q("select * from go_print_private.order_reviews where business_id=$1 and order_id=$2",[business,order])).rows[0];
  if(!book)return {required:false,can_accept:false,documents:[],set_hash:printDigest("legacy"),all_configured:false,all_visuals_accepted:false,set_accepted:false,set_accepted_at:null};
  let can_accept=true,actorScope:string|undefined;try{actorScope=(await this.actor(tx,raw,access)).digest;}catch{can_accept=false;}
  const lines=(await tx.q("select lines,state from go_print_private.immediate_orders where business_id=$1 and order_id=$2",[business,order])).rows[0];
  can_accept=can_accept&&lines?.state==="draft";
  const records=(await tx.q("select * from go_print_private.document_acceptances where business_id=$1 and order_id=$2 order by accepted_at desc,id desc",[business,order])).rows;
  const documents:DocumentReview[]=[];
  for(const line of (lines?.lines??[]) as {document_id:string}[]){const s=await this.snapshot(tx,business,order,line.document_id);
   const valid=(r:Record<string,unknown>)=>r.document_id===line.document_id&&r.configuration_hash===s.configuration_hash&&r.source_sha256===s.doc.sha256&&(!can_accept||r.actor_digest===actorScope);
   const historical=lines?.state==='submitted';
   const config=records.find(r=>valid(r)&&r.kind==="configuration"),visual=records.find(r=>valid(r)&&r.kind==="visual"&&(historical||r.artifact_revision===s.preview.artifact_revision));
   if(historical&&visual&&!s.preview.artifact_revision)s.preview.artifact_revision=String(visual.artifact_revision);
   documents.push({document_id:line.document_id,name:String(s.doc.original_name),configuration_hash:s.configuration_hash,document_revision:s.doc.sha256 as string|null,configuration_revision:s.revision,configuration:s.configuration,
    configuration_accepted:Boolean(config),configuration_accepted_at:stamp(config?.accepted_at),visual_accepted:Boolean(visual)&&(s.preview.ready||historical),visual_accepted_at:visual&&(s.preview.ready||historical)?stamp(visual.accepted_at):null,actor_kind:visual?.actor_kind as string??config?.actor_kind as string??null,preview:s.preview});
  }
  const set_hash=printDigest(canonicalPrintJSON(documents.map(d=>({document:d.document_id,source:d.document_revision,configuration:d.configuration_hash,artifact:d.preview.artifact_revision}))));
  const all_configured=documents.length>0&&documents.every(d=>d.configuration_accepted),all_visuals_accepted=all_configured&&documents.every(d=>(d.preview.ready||lines?.state==='submitted')&&d.visual_accepted);
  const accepted=all_visuals_accepted&&book.accepted_hash===set_hash&&(!can_accept||book.accepted_actor===actorScope);
  return {required:true,can_accept,documents,set_hash,all_configured,all_visuals_accepted,set_accepted:accepted,set_accepted_at:accepted?stamp(book.accepted_at):null,
   ...(history?{history:records.map(r=>({document_id:String(r.document_id),kind:String(r.kind),accepted_at:stamp(r.accepted_at)!,configuration_revision:Number(r.configuration_revision),actor_kind:String(r.actor_kind),current:documents.some(d=>d.document_id===r.document_id&&d.configuration_hash===r.configuration_hash&&(r.kind!=="visual"||d.preview.ready&&d.preview.artifact_revision===r.artifact_revision))}))}:{})};
 }
 async orderReview(business:string,order:string,access:PrintAccess,history=false){return this.tx(business,access.identity,tx=>this.reviewTx(tx,business,order,access,history));}
 async reviseDocuments(business:string,order:string,input:unknown,access:PrintAccess){
  const command=reviseImmediateDocumentsSchema.parse(input);
  const result=await this.tx(business,access.identity,async tx=>{
   await this.editable(tx,business,order,access);const original=await this.row(tx,business,order);if(original.order.version!==command.expected_version)fail("PRINT_VERSION_CONFLICT");
   const shop=(await tx.q("select * from public.print_shops where business_id=$1 and enabled",[business])).rows[0];if(!shop)fail("PRINT_SHOP_NOT_FOUND");
   const meta=(await tx.q("select lines from go_print_private.immediate_orders where business_id=$1 and order_id=$2",[business,order])).rows[0],old=meta.lines as {document_id:string}[];
   const active=(await tx.q("select d.*,r.uploaded_at from public.print_documents d join go_print_private.document_receipts r on r.business_id=d.business_id and r.document_id=d.id where d.business_id=$1 and d.order_id=$2",[business,order])).rows;
   const keys=command.documents.map(d=>'document_id' in d?d.document_id:d.client_key);if(new Set(keys).size!==keys.length)fail("INVALID_DOCUMENT_SELECTION");
   if(command.documents.length>Number(shop.max_files))fail("FILE_COUNT_EXCEEDED");let total=0;
   for(const d of command.documents){const doc='document_id' in d?active.find(v=>v.id===d.document_id&&v.status!=='deleted'&&old.some(o=>o.document_id===d.document_id)):d;if(!doc)fail("PRINT_DOCUMENT_NOT_FOUND");const size=Number(doc!.size_bytes);if(size>Number(shop.max_file_bytes))fail("FILE_SIZE_EXCEEDED");total+=size;}
   if(total>Number(shop.max_order_bytes))fail("ORDER_SIZE_EXCEEDED");
   await this.validateSelections(tx,business,command.documents,command.items);
   const lines:{document_id:string;print_option_id:string;copies:number;product_ids:string[];orientation?:"portrait"|"landscape";duplex_binding?:"long_edge"|"short_edge";layout?:import("@workspace/api-zod/go-print").PrintLayoutSettings}[]=[],mapping:{id:string;client_key:string}[]=[];
   for(const d of command.documents){let id:string;if('document_id' in d)id=d.document_id;else{const inserted=await this.insertDocument(tx,business,order,d,this.documentExpiry(tx.now,Number(shop.retention_days),access.identity,null));id=inserted.id;await tx.q("insert into go_print_private.document_review_versions(business_id,order_id,document_id) values($1,$2,$3)",[business,order,id]);mapping.push({id,client_key:d.client_key});}
    lines.push({document_id:id,print_option_id:d.print_option_id,copies:d.copies,product_ids:d.product_ids,...(d.orientation?{orientation:d.orientation}:{}),...(d.duplex_binding?{duplex_binding:d.duplex_binding}:{}),...(d.layout?{layout:d.layout}:{})});
   }
   for(const previous of old.filter(d=>!lines.some(v=>v.document_id===d.document_id))){await tx.q("update public.print_documents set status='deleted' where business_id=$1 and id=$2",[business,previous.document_id]);await tx.q("update go_print_private.file_objects set status='delete_pending' where business_id=$1 and document_id=$2 and status<>'deleted'",[business,previous.document_id]);await tx.q("update go_print_private.document_security set state='expired',reason='DOCUMENT_EXPIRED',lease_id=null,lease_until=null where business_id=$1 and document_id=$2 and state<>'expired'",[business,previous.document_id]);await this.audit(tx,business,order,"deletion_requested","OK",previous.document_id);}
   await tx.q("update go_print_private.immediate_orders set lines=$3,items=$4 where business_id=$1 and order_id=$2",[business,order,JSON.stringify(lines),JSON.stringify(command.items)]);
   await this.afterImmediateSelection(tx,business,order,old,lines);await tx.q("update public.print_orders set version=version+1,updated_at=now() where business_id=$1 and id=$2",[business,order]);return {ids:lines.map(l=>l.document_id),mapping};
  });
  const detail=await this.get(business,order,access);return {documents:result.ids.map(id=>({...(detail.documents as Record<string,unknown>[]).find(d=>d.id===id),...result.mapping.find(d=>d.id===id)}))};
 }
 protected async editable(tx:Tx,business:string,order:string,access:PrintAccess){const {raw}=await this.row(tx,business,order,true),actor=await this.actor(tx,raw,access);const meta=(await tx.q("select state,expires_at from go_print_private.immediate_orders where business_id=$1 and order_id=$2",[business,order])).rows[0];if(meta?.state!=="draft"||(meta.expires_at as Date)<=tx.now)fail("IMMEDIATE_DRAFT_EXPIRED");return actor;}
 async acceptConfiguration(business:string,order:string,document:string,input:unknown,access:PrintAccess){
  const command=acceptDocumentConfigurationSchema.parse(input);
  return this.tx(business,access.identity,async tx=>{const actor=await this.editable(tx,business,order,access),s=await this.snapshot(tx,business,order,document);
   if(command.configuration_hash!==s.configuration_hash)fail("DOCUMENT_REVIEW_CHANGED");if(!s.doc.sha256||s.doc.status==="deleted"||(s.doc.expires_at as Date)<=tx.now)fail("DOCUMENTS_REQUIRED");
   await this.validateSelections(tx,business,[s.line as {print_option_id:string;copies:number;product_ids:string[]}],[]);
   const range=(s.configuration.layout as {page_range?:unknown}|undefined)?.page_range;if(range){if(!await this.allowsPageSelection(tx,business,order))fail("PAGE_SELECTION_UNAVAILABLE");if(!s.preview.ready)fail("DOCUMENT_NOT_VALIDATED");selectedPrintPages(s.preview.page_count,range);}
   await this.record(tx,business,order,document,"configuration",s,actor,"");return {accepted:true,configuration_hash:s.configuration_hash};
  });
 }
 protected async record(tx:Tx,business:string,order:string,document:string,kind:string,s:Awaited<ReturnType<PrintReviewStore['snapshot']>>,actor:{digest:string;id:string|null;kind:string},artifact:string){
  const result=await tx.q("insert into go_print_private.document_acceptances(id,business_id,order_id,document_id,kind,configuration_revision,configuration_hash,source_sha256,artifact_revision,snapshot,actor_digest,actor_id,actor_kind) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) on conflict do nothing returning id",[randomUUID(),business,order,document,kind,s.revision,s.configuration_hash,s.doc.sha256,artifact,JSON.stringify(s.configuration),actor.digest,actor.id,actor.kind]);
  if(result.rows.length)await this.audit(tx,business,order,kind==="visual"?"visual_accepted":"configuration_accepted","OK",document,actor.kind);
 }
 async issuePreviewReceipt(business:string,order:string,document:string,page:number,access:PrintAccess,servedDigest:string){
  return this.tx(business,access.identity,async tx=>{const {raw}=await this.row(tx,business,order,true);let actor;try{actor=await this.actor(tx,raw,access);}catch{return null;}
   const required=(await tx.q("select order_id from go_print_private.order_reviews where business_id=$1 and order_id=$2",[business,order])).rows.length;if(!required)return null;
   const s=await this.snapshot(tx,business,order,document);if(!s.preview.ready||!s.doc.sha256||page<1||page>s.preview.page_count)fail("DOCUMENT_NOT_VALIDATED");
   const currentPage=await this.documentSecurityInTx(tx,business,order,document,page);if(currentPage.file?.sha256!==servedDigest)fail("DOCUMENT_REVIEW_CHANGED");
   const token=randomBytes(32).toString("base64url");await tx.q("delete from go_print_private.review_page_receipts where business_id=$1 and expires_at<=now()",[business]);
   await tx.q("insert into go_print_private.review_page_receipts(token_hash,business_id,order_id,document_id,configuration_hash,source_sha256,artifact_revision,actor_digest,page,expires_at) values($1,$2,$3,$4,$5,$6,$7,$8,$9,now()+interval '30 minutes')",[printDigest(token),business,order,document,s.configuration_hash,s.doc.sha256,s.preview.artifact_revision,actor.digest,page]);
   return {token,configuration_hash:s.configuration_hash,document_revision:s.doc.sha256,artifact_revision:s.preview.artifact_revision};
  });
 }
 async acceptVisual(business:string,order:string,document:string,input:unknown,access:PrintAccess){
  const c=acceptDocumentVisualSchema.parse(input);
  return this.tx(business,access.identity,async tx=>{const actor=await this.editable(tx,business,order,access),s=await this.snapshot(tx,business,order,document);
   if(!s.preview.ready)fail("DOCUMENT_PREVIEW_UNAVAILABLE");if(c.configuration_hash!==s.configuration_hash||c.document_revision!==s.doc.sha256||c.artifact_revision!==s.preview.artifact_revision)fail("DOCUMENT_REVIEW_CHANGED");
   if(!(await tx.q("select id from go_print_private.document_acceptances where business_id=$1 and order_id=$2 and document_id=$3 and kind='configuration' and configuration_hash=$4 and actor_digest=$5",[business,order,document,s.configuration_hash,actor.digest])).rows.length)fail("DOCUMENT_CONFIGURATION_REQUIRED");
   const receipts=(await tx.q("select distinct page from go_print_private.review_page_receipts where business_id=$1 and order_id=$2 and document_id=$3 and configuration_hash=$4 and source_sha256=$5 and artifact_revision=$6 and actor_digest=$7 and token_hash=any($8::text[]) and expires_at>now()",[business,order,document,s.configuration_hash,s.doc.sha256,s.preview.artifact_revision,actor.digest,c.receipts.map(printDigest)])).rows;
   if(receipts.length!==s.preview.page_count)fail("DOCUMENT_PAGES_NOT_VIEWED");await this.record(tx,business,order,document,"visual",s,actor,c.artifact_revision);return {accepted:true};
  });
 }
 async acceptDocumentSet(business:string,order:string,input:unknown,access:PrintAccess){const c=acceptDocumentSetSchema.parse(input);return this.tx(business,access.identity,async tx=>{const actor=await this.editable(tx,business,order,access),state=await this.reviewTx(tx,business,order,access);if(c.set_hash!==state.set_hash)fail("DOCUMENT_REVIEW_CHANGED");if(!state.all_visuals_accepted)fail("DOCUMENT_VISUAL_ACCEPTANCE_REQUIRED");await tx.q("update go_print_private.order_reviews set accepted_hash=$3,accepted_actor=$4,accepted_at=coalesce(case when accepted_hash=$3 then accepted_at end,now()) where business_id=$1 and order_id=$2",[business,order,state.set_hash,actor.digest]);await this.audit(tx,business,order,"visual_set_accepted");return {accepted:true};});}
 protected override async assertImmediateReview(tx:Tx,business:string,order:string,access:PrintAccess,_command?:unknown){const state=await this.reviewTx(tx,business,order,access);if(state.required&&(!state.set_accepted||!state.all_visuals_accepted))fail("DOCUMENT_VISUAL_ACCEPTANCE_REQUIRED");}
 protected canConfirmReview(review:OrderReview){return !review.required||review.set_accepted;}
 override async immediateView(business:string,order:string,access:PrintAccess){const value=await super.immediateView(business,order,access),review=await this.orderReview(business,order,access);return {...value,review,can_confirm:value.can_confirm&&this.canConfirmReview(review)};}
}

