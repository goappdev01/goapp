import { initialCatalogStructure, reconcileCatalogImports, validateCatalogEditorSave, catalogEditorItemSchema, type CatalogEditorSnapshot,
  type CatalogEditorItem, type CatalogEditorSave, type CatalogStructure } from "@workspace/api-zod";

type Draft={graph:CatalogStructure;items:CatalogEditorItem[]};
type Repository={read:()=>Promise<CatalogEditorSnapshot>;save:(base:CatalogEditorSnapshot,command:CatalogEditorSave)=>Promise<CatalogEditorSnapshot>};
/** Account-scoped controller. React is a subscriber; renders never write or trigger paid requests. */
export class CatalogEditorController {
  private listeners=new Set<()=>void>();private epoch=0;private active=false;
  private undoDraft:Draft|null=null;private pending:{signature:string;command:CatalogEditorSave}|null=null;
  state:{base:CatalogEditorSnapshot|null;draft:Draft|null;busy:boolean;error:string;dirty:boolean;canUndo:boolean}=
    {base:null,draft:null,busy:false,error:"",dirty:false,canUndo:false};
  constructor(private repository:Repository,private nextId:()=>string){}
  subscribe=(notify:()=>void)=>{this.listeners.add(notify);return()=>{this.listeners.delete(notify);};};
  getSnapshot=()=>this.state;
  private emit(change:Partial<typeof this.state>){this.state={...this.state,...change};for(const fn of this.listeners)fn();}
  invalidate(){this.epoch++;this.pending=null;this.undoDraft=null;this.emit({base:null,draft:null,busy:false,dirty:false,canUndo:false,error:"La sesión cambió. Vuelve a abrir el catálogo."});}
  async load(){
    if(this.active)throw Error("Hay una operación pendiente.");
    this.active=true;const epoch=this.epoch;this.emit({busy:true,error:""});
    try {const base=await this.repository.read();if(epoch!==this.epoch)return;
      const graph=base.graph?reconcileCatalogImports(base.graph,base.items,this.nextId,base.initialLayout):initialCatalogStructure(base.scope,base.items,this.nextId,base.initialLayout);
      this.undoDraft=null;this.pending=null;this.emit({base,draft:{graph,items:base.items},dirty:!!base.graph&&graph!==base.graph,canUndo:false});
    }catch(error){if(epoch===this.epoch)this.emit({error:(error as Error).message});throw error;}
    finally{this.active=false;if(epoch===this.epoch)this.emit({busy:false});}
  }
  change(work:(draft:Draft)=>Draft){
    if(this.active||!this.state.draft)throw Error("Espera a que termine la operación.");
    const next=work(this.state.draft);if(next===this.state.draft)return;
    this.undoDraft=this.state.draft;this.emit({draft:next,dirty:true,canUndo:true,error:""});
  }
  graph(work:(graph:CatalogStructure)=>CatalogStructure){this.change(draft=>({...draft,graph:work(draft.graph)}));}
  item(item:CatalogEditorItem){const checked=catalogEditorItemSchema.parse(item);this.change(draft=>({...draft,
    items:draft.items.some(v=>v.id===item.id)?draft.items.map(v=>v.id===item.id?checked:v):[...draft.items,checked]}));}
  undo(){if(this.active||!this.undoDraft)return;const next=this.undoDraft;this.undoDraft=this.state.draft;this.emit({draft:next,dirty:true});}
  async save(){
    if(this.active)throw Error("Ya se está guardando.");
    const {base,draft}=this.state;if(!base||!draft)throw Error("Carga primero el catálogo.");
    if(!this.state.dirty&&base.graph)return;
    const changes=draft.items.filter(item=>JSON.stringify(base.items.find(v=>v.id===item.id))!==JSON.stringify(item));
    const signature=JSON.stringify({graph:draft.graph,changes});
    if(!this.pending||this.pending.signature!==signature)this.pending={signature,command:{expectedRevision:base.graph?.revision??0,catalogToken:base.catalogToken,
      requestId:this.nextId(),graph:draft.graph,changes}};
    const command=this.pending.command;validateCatalogEditorSave(command,base);
    const epoch=this.epoch;this.active=true;this.emit({busy:true,error:""});
    try {const saved=await this.repository.save(base,command);if(epoch!==this.epoch)return;
      if(!saved.graph)throw Error("No se confirmó la estructura guardada.");
      this.pending=null;this.undoDraft=null;this.emit({base:saved,draft:{graph:saved.graph,items:saved.items},dirty:false,canUndo:false});
    }catch(error){if(epoch===this.epoch)this.emit({error:(error as Error).message});throw error;}
    finally{this.active=false;if(epoch===this.epoch)this.emit({busy:false});}
  }
}
