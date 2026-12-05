import { GoAiLimitNotice } from "@/components/booking-assistant/GoAiLimitNotice";
import { GoAiIdentity } from "@/components/ai/GoAiIdentity";
import React, { useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Alert, KeyboardAvoidingView, Platform, ScrollView, Text, TextInput, View, useWindowDimensions } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { Feather } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { archiveCatalogNode, applyCatalogHierarchyProposal, catalogEditorItemSchema, linkCatalogItem, moveCatalogMembership, moveCatalogSubgroup,
  renameCatalogContainer, reorderCatalogGroup, catalogRestrictionsSchema, type CatalogRestrictions, type CatalogEditorItem, type CatalogHierarchyProposal, type CatalogMembership, type CatalogStructureScope } from "@workspace/api-zod";
import { GoPressable } from "@/components/ui/GoPressable";
import { GoScreenModal } from "@/components/ui/GoScreenModal";
import { GoNavigationHand } from "@/components/ui/GoNavigationHand";
import { onSessionChanged } from "@/lib/sessionEvents";
import { useLanguage } from "@/contexts/LanguageContext";
import { useBusinessActivityPresentation } from "@/theme/businessActivityTheme";
import { createCatalogEditorRepository } from "@/data/catalogEditor";
import { CatalogEditorController } from "@/data/catalogEditorController";
import type { BookableItem } from "@/data/booking";
import { CatalogStructureGrid } from "./CatalogStructureGrid";
import { CatalogPhotoButton } from "./CatalogPhotoButton";
import { useCatalogStructureDrag } from "./useCatalogStructureDrag";

type ContainerEdit={kind:"group"|"subgroup";id?:string;parentId?:string;name:string};
const text={color:"#172B4D",fontSize:15} as const;
const action={minHeight:48,paddingHorizontal:12,justifyContent:"center" as const,alignItems:"center" as const,borderRadius:12};
const input={...text,minHeight:44,borderWidth:1,borderColor:"#9AAABD",borderRadius:10,paddingHorizontal:12,backgroundColor:"#FFFFFF"};
const errorOf=(error:unknown)=>(error instanceof Error?error.message:"No se confirmó la operación.").slice(0,240);
const nextId=()=>"xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g,c=>{const n=Math.floor(Math.random()*16);return(c==="x"?n:n&3|8).toString(16);});
const confirm=(title:string,message:string,work:()=>void)=>{
  if(Platform.OS==="web"){
    const ask=(globalThis as {confirm?:(message:string)=>boolean}).confirm;
    if(!ask)throw Error("No está disponible la confirmación. No se aplicó ningún cambio.");
    if(ask(title+"\n\n"+message))work();
  }else Alert.alert(title,message,[{text:"Cancelar",style:"cancel"},{text:"Confirmar",onPress:work}]);
};

/** One canonical editor. Every edit remains a draft until the atomic server Save. */
export function CatalogUniversalEditor({scope,account,onCancel,onSaved}:{scope:CatalogStructureScope;account:string;onCancel:()=>void;onSaved:()=>Promise<void>}) {
  const repository=useMemo(()=>createCatalogEditorRepository(scope,account),[JSON.stringify(scope),account]);
  return <CatalogUniversalEditorScreen scope={scope} account={account} onCancel={onCancel} onSaved={onSaved} repository={repository}/>;
}
/** Injectable repository boundary for isolated UI tests; production always uses the authenticated adapter above. */
export function CatalogUniversalEditorScreen({scope,account,onCancel,onSaved,repository,localReview=false}:{scope:CatalogStructureScope;account:string;onCancel:()=>void;onSaved:()=>Promise<void>;
  repository:ReturnType<typeof createCatalogEditorRepository>;localReview?:boolean}) {
  const controller=useMemo(()=>new CatalogEditorController(repository,nextId),[repository]);
  const state=useSyncExternalStore(controller.subscribe,controller.getSnapshot,controller.getSnapshot);
  const insets=useSafeAreaInsets(),hand=useContext(GoNavigationHand),{lang}=useLanguage(),{width}=useWindowDimensions();
  const label=(es:string,en:string)=>lang==="en"?en:es;
  const {color}=useBusinessActivityPresentation({}),accent=color("#D97706");
  const [collapsed,setCollapsed]=useState<Set<string>>(new Set()),[container,setContainer]=useState<ContainerEdit|null>(null);
  const [itemEdit,setItemEdit]=useState<{item:CatalogEditorItem;membershipId?:string;subgroupId?:string}|null>(null);
  const [picker,setPicker]=useState<{subgroupId:string;moveId?:string}|null>(null);
  const [query,setQuery]=useState(""),[error,setError]=useState(""),[saved,setSaved]=useState(false),[archives,setArchives]=useState(false);
  const [aiConsent,setAiConsent]=useState(false),[privacy,setPrivacy]=useState(false),[organizing,setOrganizing]=useState(false);
  const [proposal,setProposal]=useState<CatalogHierarchyProposal|null>(null);
  const jobs=useRef(new Map<string,{requestId:string;result?:CatalogHierarchyProposal}>()),running=useRef(false),epoch=useRef(0);
  const draft=state.draft,locked=state.busy||organizing;
  useEffect(()=>{void controller.load().catch(()=>{});return onSessionChanged(()=>{epoch.current++;controller.invalidate();setItemEdit(null);setContainer(null);setPicker(null);setProposal(null);jobs.current.clear();});},[controller]);
  useEffect(()=>()=>{epoch.current++;controller.invalidate();},[controller]);
  const fail=(failure:unknown)=>setError(errorOf(failure));
  const commit=(work:()=>void)=>{try{work();setError("");setSaved(false);}catch(failure){fail(failure);}};
  const drag=useCatalogStructureDrag(draft?.graph??null,locked||!!itemEdit||!!container||!!picker||!!proposal,
    (kind,id,target)=>commit(()=>controller.graph(graph=>kind==="group"?reorderCatalogGroup(graph,id,target.beforeId)
      :kind==="subgroup"?moveCatalogSubgroup(graph,id,target.parentId,target.beforeId):moveCatalogMembership(graph,id,target.parentId,target.beforeId))),
    id=>setCollapsed(previous=>{if(!previous.has(id))return previous;const next=new Set(previous);next.delete(id);return next;}),fail);
  const cancel=()=>{
    if(locked)return;if(drag.drag){drag.end(false);return;}
    if(itemEdit||container||picker||aiConsent||proposal){setItemEdit(null);setContainer(null);setPicker(null);setAiConsent(false);setProposal(null);return;}
    if(state.dirty)confirm(label("Descartar cambios","Discard changes"),label("El catálogo guardado no cambiará.","The saved catalogue will not change."),onCancel);else onCancel();
  };
  const addItem=(subgroupId:string,kind:"product"|"service")=>{
    setPicker(null);setItemEdit({subgroupId,item:{id:scope.kind==="business"?nextId():scope.businessId+(kind==="product"?"_product_":"_service_")+nextId(),
      kind,name:"",description:"",price:0,currency:"EUR",duration:kind==="product"?0:30,active:scope.kind==="owner-document",private:true,photos:[]}});
  };
  const saveContainer=()=>{
    if(!container)return;
    commit(()=>controller.graph(graph=>{
      if(container.id)return renameCatalogContainer(graph,container.kind,container.id,container.name);
      const name=container.name.trim();if(!name||name.length>120)throw Error(label("Escribe un nombre de hasta 120 caracteres.","Enter a name up to 120 characters."));
      const id=nextId();return container.kind==="group"?{...graph,groups:[...graph.groups,{id,name,order:graph.groups.length,archived:false}]}
        :{...graph,subgroups:[...graph.subgroups,{id,name,groupId:container.parentId!,order:graph.subgroups.filter(row=>row.groupId===container.parentId).length,archived:false}]};
    }));
    if(container.name.trim())setContainer(null);
  };
  const organize=async()=>{
    if(running.current||!state.base||!draft)return;
    running.current=true;setOrganizing(true);setAiConsent(false);setError("");const ticket=epoch.current;
    try{
      const ids=[...new Set(draft.graph.memberships.filter(m=>!m.archived).map(m=>m.itemId))];
      if(!ids.length)throw Error(label("Añade primero productos o servicios.","Add products or services first."));
      // Unsaved canonical changes must not be sent as if they were authoritative server data.
      if(draft.items.some(item=>JSON.stringify(state.base!.items.find(row=>row.id===item.id))!==JSON.stringify(item)))
        throw Error(label("Guarda primero las fichas editadas antes de pedir la propuesta.","Save edited items before requesting a proposal."));
      const rows:CatalogHierarchyProposal=[];
      for(let offset=0;offset<ids.length;offset+=40){
        if(ticket!==epoch.current)return;
        const batch=ids.slice(offset,offset+40),signature=JSON.stringify([state.base.catalogToken,batch]);
        let job=jobs.current.get(signature);if(!job){job={requestId:nextId()};jobs.current.set(signature,job);}
        if(!job.result)job.result=await repository.organize(state.base,batch,job.requestId);
        if(ticket!==epoch.current)return;rows.push(...job.result);
      }
      setProposal(rows);
    }catch(failure){if(ticket===epoch.current)fail(failure);}
    finally{running.current=false;if(ticket===epoch.current)setOrganizing(false);}
  };
  const save=async()=>{
    setError("");setSaved(false);
    try{await controller.save();setSaved(true);
      try{await onSaved();}catch{setError(label("El catálogo se guardó. No se pudo refrescar la pantalla anterior; vuelve a abrirla.","The catalogue was saved. The previous screen could not refresh; reopen it."));}
    }catch(failure){fail(failure);}
  };
  const items:BookableItem[]=draft?.items.map(item=>({id:item.id,businessId:scope.businessId,title:item.name,type:state.base?.activity.activity||item.kind,catalogKind:item.kind,
    description:item.description,durationMinutes:item.duration,price:item.price??0,priceKnown:item.price!==null,currency:item.currency,active:item.active,visible:true,
    customerCapacity:1,unitQuantity:1,paymentRequired:false,photoUri:item.photos[0],photoUris:item.photos}))??[];
  const footer=(children:React.ReactNode)=><View style={{flexDirection:hand==="left"?"row-reverse":"row",flexWrap:"wrap",alignItems:"center",justifyContent:"space-between",gap:4,paddingHorizontal:8,paddingTop:6,paddingBottom:Math.max(8,insets.bottom),borderTopWidth:1,borderTopColor:"#CCD5DF",backgroundColor:"#FFFFFF"}}>{children}</View>;
  const button=(title:string,onPress:()=>void|Promise<void>,disabled=false,bg="#EDF2F7")=><GoPressable accessibilityRole="button" accessibilityLabel={title} disabled={disabled} onPress={onPress} onActionError={fail} style={[action,{backgroundColor:bg}]}><Text style={[text,{fontWeight:"700"}]}>{title}</Text></GoPressable>;
  const heading=container?label("Grupo / subgrupo","Group / subgroup"):picker?label("Añadir ficha","Add item"):proposal?label("Propuesta GO IA","GO IA proposal"):label("Catálogo","Catalogue");
  return <GoScreenModal visible presentationStyle="fullScreen" animationType="slide" onRequestClose={cancel}>
    <GestureHandlerRootView style={{flex:1,backgroundColor:"#F3F6FA"}}><View ref={drag.root} style={{flex:1,paddingTop:insets.top,paddingLeft:insets.left,paddingRight:insets.right}}
      onLayout={()=>{drag.end(false);drag.measure();}} {...(Platform.OS==="web"?{onPointerCancel:()=>drag.end(false),onPointerUp:()=>drag.end(true)}:{})}>
      <KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS==="ios"?"padding":undefined}>
        <GoAiLimitNotice visible={aiConsent||!!proposal} appearance="light">
          {({ indicator, notice }) => <>
        <View style={{minHeight:52,flexDirection:"row",alignItems:"center",justifyContent:"space-between",paddingHorizontal:12}}><Text accessibilityRole="header" style={[text,{fontSize:21,fontWeight:"800",flex:1}]}>{heading}</Text>
          {indicator}
          {!container&&!picker&&!proposal&&button("+ "+label("Grupo","Group"),()=>setContainer({kind:"group",name:""}),locked)}</View>
        {!!(error||state.error)&&<Text accessibilityRole="alert" style={{color:"#A32323",paddingHorizontal:12,paddingBottom:6}}>{error||state.error}</Text>}
        {saved&&<Text accessibilityLiveRegion="polite" style={{color:"#22613A",paddingHorizontal:12}}>{localReview?label("Borrador local guardado","Local draft saved"):label("Catálogo guardado","Catalogue saved")}</Text>}
        <View ref={drag.viewport} style={{flex:1}} onLayout={drag.measure}>
          <ScrollView ref={drag.scroll} scrollEnabled={!drag.drag} keyboardShouldPersistTaps="handled" scrollEventThrottle={16} {...drag.scrollProps} contentContainerStyle={{padding:12,paddingBottom:28,gap:12}}>
            {state.busy&&!draft&&<Text style={text}>{label("Recuperando catálogo…","Loading catalogue…")}</Text>}
            {!draft&&!state.busy&&button(label("Reintentar","Retry"),()=>controller.load())}
            {container?<View style={{gap:10}}><TextInput style={input} value={container.name} onChangeText={name=>setContainer({...container,name})} maxLength={120} accessibilityLabel={label("Nombre","Name")} autoFocus/>
              {button(label("Confirmar nombre","Confirm name"),saveContainer)}
              {container.id&&button(label("Archivar grupo sin borrar fichas","Archive group without deleting items"),()=>confirm(label("Archivar","Archive"),label("Se conservan los productos y asociaciones para recuperarlos.","Products and links are retained for recovery."),()=>{commit(()=>controller.graph(g=>archiveCatalogNode(g,container.kind,container.id!,true)));setContainer(null);}))}</View>
            :picker&&draft?<View style={{gap:8}}>
              {!picker.moveId&&<View style={{flexDirection:"row",gap:8}}>{button("+ "+label("Producto","Product"),()=>addItem(picker.subgroupId,"product"))}{button("+ "+label("Servicio","Service"),()=>addItem(picker.subgroupId,"service"))}</View>}
              <TextInput style={input} value={query} onChangeText={setQuery} placeholder={label("Buscar ficha existente","Find existing item")} accessibilityLabel={label("Buscar","Search")}/>
              {draft.items.filter(item=>item.active&&item.name.toLocaleLowerCase().includes(query.toLocaleLowerCase())).map(item=>button(item.name,()=>{
                commit(()=>controller.graph(g=>linkCatalogItem(g,item.id,picker.subgroupId,nextId())));setPicker(null);
              }))}
            </View>:proposal?<View style={{gap:8}}><Text style={text}>{label("Revisa antes de aplicar al borrador. No se ha guardado nada.","Review before applying to the draft. Nothing has been saved.")}</Text>
              <View style={{gap:8}}>
              {notice}
              {proposal.map(row=><View key={row.id} style={{borderWidth:1,borderColor:accent,padding:10,borderRadius:12}}><Text style={[text,{fontWeight:"700"}]}>{row.group} · {row.subgroup}</Text><Text style={text}>{draft?.items.find(i=>i.id===row.id)?.name}</Text></View>)}
              {button(label("Aplicar al borrador","Apply to draft"),()=>{commit(()=>controller.graph(g=>applyCatalogHierarchyProposal(g,proposal,nextId)));setProposal(null);})}
              </View>
            </View>:draft?<>
              {aiConsent?<View style={{padding:12,borderWidth:1,borderColor:accent,borderRadius:12,gap:8}}>
                <Text style={text}>{label("Al pulsar Proponer con GO IA autorizas el procesamiento de los nombres y descripciones seleccionados.","By pressing Propose with GO IA you authorise processing of the selected names and descriptions.")}</Text>
                {button(label("Privacidad y condiciones","Privacy and terms"),()=>setPrivacy(v=>!v))}
                {privacy&&<Text style={text}>{label("GO envía solo estos datos mediante su servidor al proveedor actual, OpenAI, para preparar una propuesta editable. Evita información personal innecesaria. Se utiliza store:false, que no garantiza retención cero. GO IA puede cometer errores. No se guardan fichas ni se realizan reservas al proponer.","GO sends only these data through its server to the current processor, OpenAI, to prepare an editable proposal. Avoid unnecessary personal data. store:false does not guarantee zero retention. GO IA may make mistakes. Proposing neither saves items nor makes bookings.")}</Text>}
                {button(label("Proponer con GO IA","Propose with GO IA"),organize,locked,"#FFD43B")}
              </View>:null}
              <View>
              {notice}
              <CatalogStructureGrid graph={draft.graph} items={items} width={Math.max(180,width-insets.left-insets.right-24)} disabled={locked} collapsed={collapsed}
                onToggle={id=>{if(!drag.canPress())return;setCollapsed(prev=>{const next=new Set(prev);if(next.has(id))next.delete(id);else next.add(id);return next;});}}
                onRename={(kind,id)=>{if(!drag.canPress())return;const row=(kind==="group"?draft.graph.groups:draft.graph.subgroups).find(v=>v.id===id);if(row)setContainer({kind,id,name:row.name});}}
                onAddSubgroup={parentId=>setContainer({kind:"subgroup",parentId,name:""})} onAddItem={subgroupId=>{setQuery("");setPicker({subgroupId});}}
                onEditItem={(id,membershipId)=>{if(!drag.canPress())return;const item=draft.items.find(v=>v.id===id);if(item)setItemEdit({item:{...item,photos:[...item.photos]},membershipId});}}
                drag={drag.bindings}/>
              </View>
              {button(label("Archivados / sin asignar","Archived / unassigned"),()=>setArchives(v=>!v),locked)}
              {archives&&<View style={{gap:6}}>{[...draft.graph.groups.map(r=>({...r,kind:"group" as const})),...draft.graph.subgroups.map(r=>({...r,kind:"subgroup" as const}))].filter(r=>r.archived)
                .map(row=>button(label("Recuperar ","Restore ")+row.name,()=>commit(()=>controller.graph(g=>archiveCatalogNode(g,row.kind,row.id,false))),locked))}
                {draft.items.filter(item=>!draft.graph.memberships.some(m=>m.itemId===item.id&&!m.archived)).map(item=>button(item.name,()=>setItemEdit({item}),locked))}</View>}
            </>:null}
          </ScrollView>
        </View>
        {footer(<>{button(label("Cancelar","Cancel"),cancel,locked)}{!container&&!picker&&!proposal&&<>
          <GoPressable accessibilityRole="button" accessibilityLabel={label("Deshacer","Undo")} disabled={locked||!state.canUndo} onPress={()=>controller.undo()} style={action}><Feather name="rotate-ccw" size={24} color="#172B4D"/></GoPressable>
          {!localReview&&<GoPressable accessibilityRole="button" accessibilityLabel={label("Organizar con GO IA","Organize with GO IA")} busy={organizing} disabled={locked||!draft} onPress={()=>setAiConsent(v=>!v)} style={{width:54,height:54,borderRadius:27,alignItems:"center",justifyContent:"center"}}><GoAiIdentity size={54} activity={organizing?"processing":"available"}/></GoPressable>}
          <GoPressable accessibilityRole="button" accessibilityLabel={label("Guardar","Save")} busy={state.busy} disabled={locked||!draft||!!drag.drag} onPress={save} style={[action,{backgroundColor:accent}]}><Text style={{color:"#FFFFFF",fontWeight:"800"}}>{label("Guardar","Save")}</Text></GoPressable>
        </>}</>)}
          </>}
        </GoAiLimitNotice>
      </KeyboardAvoidingView>
      {drag.drag&&<View pointerEvents="none" style={{position:"absolute",left:drag.drag.x-drag.origin.current.x-drag.drag.grabX,top:drag.drag.y-drag.origin.current.y-drag.drag.grabY,
        width:Math.min(drag.drag.rect.width,260),minHeight:65,padding:12,borderWidth:2,borderColor:accent,borderRadius:14,backgroundColor:"#FFFFFF",transform:[{scale:1.04},{rotate:"-2deg"}],
        elevation:14,shadowColor:"#000",shadowOpacity:.25,shadowRadius:10,shadowOffset:{width:0,height:6}}}><Text style={[text,{fontWeight:"800"}]}>{draft?.items.find(i=>i.id===draft.graph.memberships.find(m=>m.id===drag.drag!.id)?.itemId)?.name
          ??draft?.graph.groups.find(g=>g.id===drag.drag!.id)?.name??draft?.graph.subgroups.find(g=>g.id===drag.drag!.id)?.name}</Text></View>}
    </View></GestureHandlerRootView>
    {itemEdit&&<CatalogItemEditor localReview={localReview} value={itemEdit.item} scope={scope} activityType={state.base?.activity.activity||state.base?.activity.sector||itemEdit.item.kind}
      membership={draft?.graph.memberships.find(row=>row.id===itemEdit.membershipId)} subgroupId={itemEdit.subgroupId}
      operationalRules={state.base?.capabilities.operationalRules===true} ruleReferences={state.base?.ruleReferences}
      onCancel={()=>setItemEdit(null)} onSave={(item,offer)=>{
      controller.change(current=>{
        const graph=itemEdit.subgroupId&&!itemEdit.membershipId?linkCatalogItem(current.graph,item.id,itemEdit.subgroupId,nextId()):current.graph;
        const membership=graph.memberships.find(row=>row.id===itemEdit.membershipId)??graph.memberships.find(row=>row.itemId===item.id&&row.subgroupId===itemEdit.subgroupId);
        const nextGraph=membership?{...graph,memberships:graph.memberships.map(row=>row.id===membership.id?{...row,...offer}:row)}:graph;
        return {items:current.items.some(row=>row.id===item.id)?current.items.map(row=>row.id===item.id?item:row):[...current.items,item],graph:nextGraph};
      });setItemEdit(null);setSaved(false);
    }} onUnlink={itemEdit.membershipId?()=>{commit(()=>controller.graph(g=>archiveCatalogNode(g,"membership",itemEdit.membershipId!,true)));setItemEdit(null);}:undefined}
      destinations={draft?.graph.subgroups.filter(s=>!s.archived&&draft.graph.groups.some(g=>g.id===s.groupId&&!g.archived)).map(s=>({id:s.id,name:(draft.graph.groups.find(g=>g.id===s.groupId)?.name??"")+" · "+s.name}))??[]}
      onLink={(destination,move,item)=>{controller.change(current=>({items:current.items.some(row=>row.id===item.id)?current.items.map(row=>row.id===item.id?item:row):[...current.items,item],
        graph:move&&itemEdit.membershipId?moveCatalogMembership(current.graph,itemEdit.membershipId,destination,null):linkCatalogItem(current.graph,item.id,destination,nextId())}));setItemEdit(null);setSaved(false);}}/>}
  </GoScreenModal>;
}

function CatalogItemEditor({value,scope,activityType,membership,subgroupId,operationalRules,ruleReferences,onCancel,onSave,onUnlink,destinations,onLink,localReview}:{value:CatalogEditorItem;scope:CatalogStructureScope;activityType:string;
  membership?:CatalogMembership;subgroupId?:string;operationalRules:boolean;localReview?:boolean;ruleReferences?:import("@workspace/api-zod").CatalogEditorSnapshot["ruleReferences"];
  onCancel:()=>void;onSave:(item:CatalogEditorItem,offer:{restrictions?:CatalogRestrictions;priceOverride?:CatalogMembership["priceOverride"]})=>void;onUnlink?:()=>void;destinations:{id:string;name:string}[];onLink:(id:string,move:boolean,item:CatalogEditorItem)=>void}) {
  const [item,setItem]=useState(value),[price,setPrice]=useState(value.name&&value.price!==null?String(value.price):""),[duration,setDuration]=useState(value.name?String(value.duration):""),[error,setError]=useState("");
  const [offerOpen,setOfferOpen]=useState(!!membership?.priceOverride||!!membership?.restrictions),[offerPrice,setOfferPrice]=useState(membership?.priceOverride?(membership.priceOverride.amountCents/100).toFixed(2).replace(".00",""):"");
  const [rules,setRules]=useState<CatalogRestrictions>(membership?.restrictions??{});
  const [minDate,setMinDate]=useState(membership?.restrictions?.dateRanges?.[0]?.from??""),[maxDate,setMaxDate]=useState(membership?.restrictions?.dateRanges?.[0]?.to??"");
  const [quantity,setQuantity]=useState(membership?.restrictions?.maxQuantity?.toString()??""),[party,setParty]=useState(membership?.restrictions?.maxPartySize?.toString()??""),[durationMax,setDurationMax]=useState(membership?.restrictions?.maxDurationMinutes?.toString()??"");
  const [link,setLink]=useState<"move"|"link"|null>(null);const insets=useSafeAreaInsets(),{lang}=useLanguage(),hand=useContext(GoNavigationHand);
  const label=(es:string,en:string)=>lang==="en"?en:es;
  const weekdayNames=lang==="en"?["Mon","Tue","Wed","Thu","Fri","Sat","Sun"]:["L","M","X","J","V","S","D"],weekdayValues=[1,2,3,4,5,6,0];
  const channels:[NonNullable<CatalogRestrictions["channels"]>[number],string,string][]=[
    ["booking",label("Reserva","Booking"),"booking"],["service",label("Servicio","Service"),"service"],["onsite",label("Presencial","Onsite"),"onsite"],
    ["pickup",label("Recogida","Pickup"),"pickup"],["delivery",label("Entrega","Delivery"),"delivery"]];
  const toggleRuleId=(key:"staffIds"|"availabilityWindowIds",id:string)=>setRules(current=>{
    const values=new Set(current[key]??[]);if(values.has(id))values.delete(id);else values.add(id);
    return {...current,[key]:values.size?[...values]:undefined};
  });
  const checkedItem=()=>{
    if(!/^\d{1,6}([.,]\d{1,2})?$/.test(price.trim()))throw Error(label("Revisa el precio.","Check the price."));
    const checked={...item,name:item.name.trim(),price:Number(price.replace(",",".")),duration:item.kind==="product"?0:Number(duration)};
    // Same validation in controller and server. No invented duration for products.
    if(!checked.name||checked.name.length>120||checked.price>100000||!Number.isInteger(checked.duration)||checked.kind==="service"&&(checked.duration<1||checked.duration>1440))throw Error(label("Revisa nombre, precio y duración.","Check name, price and duration."));
    return catalogEditorItemSchema.parse(checked);
  };
  const save=()=>{try{
    let restrictions:CatalogRestrictions|undefined;
    if(operationalRules){
      const next={...rules};
      if(minDate||maxDate){if(!/^\d{4}-\d{2}-\d{2}$/.test(minDate)||!/^\d{4}-\d{2}-\d{2}$/.test(maxDate))throw Error(label("Completa ambas fechas como AAAA-MM-DD.","Enter both dates as YYYY-MM-DD."));next.dateRanges=[{from:minDate,to:maxDate},...(rules.dateRanges??[]).slice(1)];}
      else if(next.dateRanges?.length){next.dateRanges=next.dateRanges.slice(1);if(!next.dateRanges.length)delete next.dateRanges;}
      for(const [key,value] of [["maxQuantity",quantity],["maxPartySize",party],["maxDurationMinutes",durationMax]] as const){
        if(value.trim()){if(!/^[1-9]\d{0,3}$/.test(value.trim()))throw Error(label("Los límites deben ser enteros positivos.","Limits must be positive whole numbers."));(next as Record<string,unknown>)[key]=Number(value);}
        else delete (next as Record<string,unknown>)[key];
      }
      restrictions=catalogRestrictionsSchema.parse(next);if(!Object.keys(restrictions).length)restrictions=undefined;
    }
    const normalizedOfferPrice=offerPrice.trim().replace(",",".");let priceOverride:CatalogMembership["priceOverride"];
    if(operationalRules&&normalizedOfferPrice){if(!/^\d{1,8}(?:\.\d{1,2})?$/.test(normalizedOfferPrice))throw Error(label("Precio de oferta inválido.","Offer price is invalid."));const amountCents=Math.round(Number(normalizedOfferPrice)*100);
      if(!Number.isSafeInteger(amountCents)||amountCents>9999999999)throw Error(label("El precio de oferta supera el límite.","The offer price exceeds the limit."));priceOverride={amountCents,currency:item.currency};}
    onSave(checkedItem(),{restrictions,priceOverride});
  }catch(failure){setError(errorOf(failure));}};
  return <GoScreenModal visible presentationStyle="fullScreen" onRequestClose={onCancel}><KeyboardAvoidingView style={{flex:1,paddingTop:insets.top,backgroundColor:"#F4F7FA"}} behavior={Platform.OS==="ios"?"padding":undefined}>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{padding:16,gap:10}}><Text accessibilityRole="header" style={[text,{fontSize:22,fontWeight:"800"}]}>{label("Ficha","Item")}</Text>
      {!!error&&<Text accessibilityRole="alert" style={{color:"#A32323"}}>{error}</Text>}
      {link?<>{destinations.map(target=><GoPressable key={target.id} accessibilityRole="button" accessibilityLabel={target.name} onPress={()=>onLink(target.id,link==="move",checkedItem())} onActionError={failure=>setError(errorOf(failure))} style={action}><Text style={text}>{target.name}</Text></GoPressable>)}</>:<>
        <Text style={text}>{label("Nombre","Name")}</Text><TextInput style={input} value={item.name} onChangeText={name=>setItem({...item,name})} maxLength={120} accessibilityLabel={label("Nombre","Name")}/>
        <Text style={text}>{label("Precio","Price")} ({item.currency})</Text><TextInput style={input} value={price} onChangeText={setPrice} keyboardType="decimal-pad" accessibilityLabel={label("Precio","Price")}/>
        {item.kind==="service"&&<><Text style={text}>{label("Duración en minutos","Duration in minutes")}</Text><TextInput style={input} value={duration} onChangeText={setDuration} keyboardType="number-pad" accessibilityLabel={label("Duración","Duration")}/></>}
        <Text style={text}>{label("Descripción","Description")}</Text><TextInput style={[input,{minHeight:90,textAlignVertical:"top"}]} multiline value={item.description} onChangeText={description=>setItem({...item,description})} maxLength={1000} accessibilityLabel={label("Descripción","Description")}/>
        {!localReview&&<CatalogPhotoButton id={item.id} businessId={scope.businessId} title={item.name} type={activityType} photoUri={item.photos[0]} photoUris={item.photos} demo={scope.kind==="owner-document"}
          ownerScope={scope.kind==="owner-document"?{document:scope.documentKey,ownerUserId:scope.ownerUserId}:undefined} onChange={(_uri,photos)=>setItem({...item,photos:photos??[]})}/>}
        {scope.kind==="business"&&<GoPressable accessibilityRole="button" onPress={()=>confirm(item.private?label("Publicar ficha","Publish item"):label("Retirar de publicación","Unpublish item"),
          label("Se aplicará al guardar, respetando la publicación del establecimiento. Las reservas existentes se conservan.","Applied on Save, subject to the establishment's publication. Existing bookings are retained."),()=>setItem({...item,private:!item.private,active:item.private}))} style={action}>
          <Text style={text}>{item.private?label("Privada · Publicar ficha","Private · Publish item"):label("Retirar de publicación","Unpublish item")}</Text></GoPressable>}
        {operationalRules&&<View style={{borderWidth:1,borderColor:"#C7D2DE",borderRadius:12,padding:10,gap:8}}>
          <GoPressable accessibilityRole="button" accessibilityState={{expanded:offerOpen}} onPress={()=>setOfferOpen(v=>!v)} style={[action,{backgroundColor:"#FFF7D6"}]}>
            <Text style={[text,{fontWeight:"800"}]}>{offerOpen?"▾ ":"▸ "}{label("Precio y condiciones de esta oferta","Offer price and conditions")}</Text>
          </GoPressable>
          {offerOpen&&<>
            <Text style={text}>{label("Precio específico (vacío = precio de la ficha)","Offer price (blank = catalogue price)")}</Text>
            <TextInput style={input} value={offerPrice} onChangeText={setOfferPrice} keyboardType="decimal-pad" accessibilityLabel={label("Precio de esta oferta","Offer price")}/>
            <Text style={[text,{fontWeight:"700"}]}>{label("Días permitidos","Allowed weekdays")}</Text>
            <View style={{flexDirection:"row",flexWrap:"wrap",gap:4}}>{weekdayValues.map((day,index)=>{const checked=rules.weekdays===undefined||rules.weekdays.includes(day);return <GoPressable key={day} accessibilityRole="checkbox" accessibilityState={{checked}} onPress={()=>setRules(current=>{
              if(current.weekdays===undefined)return {...current,weekdays:weekdayValues.filter(value=>value!==day)};
              const next=current.weekdays.includes(day)?current.weekdays.filter(value=>value!==day):[...current.weekdays,day];return {...current,weekdays:next.length===7?undefined:next};
            })} style={[action,{minHeight:38,minWidth:38,paddingHorizontal:8,backgroundColor:checked?"#F6C445":"#F1F4F7"}]}><Text style={text}>{weekdayNames[index]}</Text></GoPressable>;})}</View>
            <Text style={[text,{fontWeight:"700"}]}>{label("Fechas permitidas (AAAA-MM-DD)","Allowed dates (YYYY-MM-DD)")}</Text>
            <View style={{flexDirection:"row",gap:8}}><TextInput style={[input,{flex:1,minWidth:0}]} value={minDate} onChangeText={setMinDate} placeholder="Desde" accessibilityLabel={label("Fecha desde","Start date")}/><TextInput style={[input,{flex:1,minWidth:0}]} value={maxDate} onChangeText={setMaxDate} placeholder="Hasta" accessibilityLabel={label("Fecha hasta","End date")}/></View>
            <Text style={[text,{fontWeight:"700"}]}>{label("Canales","Channels")}</Text>
            <View style={{flexDirection:"row",flexWrap:"wrap",gap:4}}>{channels.map(([channel,title])=>{const checked=rules.channels===undefined||rules.channels.includes(channel);return <GoPressable key={channel} accessibilityRole="checkbox" accessibilityState={{checked}} onPress={()=>setRules(current=>{
              if(current.channels===undefined)return {...current,channels:channels.map(row=>row[0]).filter(value=>value!==channel)};
              const next=current.channels.includes(channel)?current.channels.filter(value=>value!==channel):[...current.channels,channel];return {...current,channels:next.length===channels.length?undefined:next};
            })} style={[action,{minHeight:38,paddingHorizontal:8,backgroundColor:checked?"#F6C445":"#F1F4F7"}]}><Text style={text}>{title}</Text></GoPressable>;})}</View>
            <View style={{flexDirection:"row",gap:8}}>
              <View style={{flex:1}}><Text style={text}>{label("Cantidad máx.","Max quantity")}</Text><TextInput style={input} value={quantity} onChangeText={setQuantity} keyboardType="number-pad" accessibilityLabel={label("Cantidad máxima","Maximum quantity")}/></View>
              <View style={{flex:1}}><Text style={text}>{label("Comensales máx.","Max party size")}</Text><TextInput style={input} value={party} onChangeText={setParty} keyboardType="number-pad" accessibilityLabel={label("Comensales máximos","Maximum party size")}/></View>
              <View style={{flex:1}}><Text style={text}>{label("Minutos máx.","Max minutes")}</Text><TextInput style={input} value={durationMax} onChangeText={setDurationMax} keyboardType="number-pad" accessibilityLabel={label("Duración máxima","Maximum duration")}/></View>
            </View>
            {!!ruleReferences?.staff.length&&<><Text style={[text,{fontWeight:"700"}]}>{label("Profesionales permitidos","Allowed professionals")}</Text>{ruleReferences.staff.map(person=>{const checked=rules.staffIds===undefined||rules.staffIds.includes(person.id);return <GoPressable key={person.id} accessibilityRole="checkbox" accessibilityState={{checked}} onPress={()=>toggleRuleId("staffIds",person.id)} style={[action,{backgroundColor:checked?"#F6C445":"#F1F4F7"}]}><Text style={text}>{checked?"✓ ":"□ "}{person.name}</Text></GoPressable>;})}</>}
            {!!ruleReferences?.availabilityWindows.length&&<><Text style={[text,{fontWeight:"700"}]}>{label("Horarios permitidos","Allowed availability windows")}</Text>{ruleReferences.availabilityWindows.map(window=>{const checked=rules.availabilityWindowIds===undefined||rules.availabilityWindowIds.includes(window.id);return <GoPressable key={window.id} accessibilityRole="checkbox" accessibilityState={{checked}} onPress={()=>toggleRuleId("availabilityWindowIds",window.id)} style={[action,{backgroundColor:checked?"#F6C445":"#F1F4F7"}]}><Text style={text}>{checked?"✓ ":"□ "}{weekdayNames[weekdayValues.indexOf(window.weekday)]} {window.startTime.slice(0,5)}–{window.endTime.slice(0,5)}{window.staffId?" · "+(ruleReferences.staff.find(p=>p.id===window.staffId)?.name??""):""}</Text></GoPressable>;})}</>}
          </>}
        </View>}
        {onUnlink&&<GoPressable accessibilityRole="button" onPress={()=>confirm(label("Retirar de este subgrupo","Unlink from this subgroup"),label("El producto y sus otras asociaciones se conservan.","The item and its other links are retained."),onUnlink)} style={action}><Text style={{color:"#A32323"}}>{label("Retirar de este subgrupo","Unlink from this subgroup")}</Text></GoPressable>}
        <View style={{flexDirection:"row",flexWrap:"wrap",gap:8}}>{onUnlink&&<GoPressable accessibilityRole="button" onPress={()=>setLink("move")} style={action}><Text style={text}>{label("Mover","Move")}</Text></GoPressable>}<GoPressable accessibilityRole="button" onPress={()=>setLink("link")} style={action}><Text style={text}>{label("Vincular también","Also link")}</Text></GoPressable></View>
        {item.kind==="product"&&scope.kind==="owner-document"&&<GoPressable accessibilityRole="button" onPress={()=>setItem({...item,active:!item.active})} style={action}><Text style={text}>{item.active?label("Desactivar ficha sin borrar datos","Deactivate item without deleting data"):label("Recuperar ficha","Restore item")}</Text></GoPressable>}
      </>}
    </ScrollView><View style={{paddingBottom:Math.max(8,insets.bottom),paddingHorizontal:12,flexDirection:hand==="left"?"row-reverse":"row",flexWrap:"wrap",justifyContent:"space-between",backgroundColor:"#FFFFFF"}}>
      <GoPressable accessibilityRole="button" onPress={onCancel} style={action}><Text style={text}>{label("Cancelar","Cancel")}</Text></GoPressable>
      <GoPressable accessibilityRole="button" onPress={save} style={action}><Text style={[text,{fontWeight:"800"}]}>{label("Aplicar al borrador","Apply to draft")}</Text></GoPressable>
    </View>
  </KeyboardAvoidingView></GoScreenModal>;
}
