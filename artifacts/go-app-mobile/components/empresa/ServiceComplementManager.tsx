import { useBusinessActivityPresentation } from "@/theme/businessActivityTheme";
import { GoPressable } from "@/components/ui/GoPressable";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Modal, ScrollView, Text, TextInput, TouchableOpacity, View } from "react-native";
import { createBookableItem, getOwnedBookableItems, isCloudId, saveBookableItem, type BookableItem } from "@/data/booking";
import { manageAssociations, parseEuroSupplement, type CatalogAssociation } from "@/data/catalogAssociations";
import { createDemoBookingRepository } from "@/data/demoBookingRepository";
import { useBusinessConfig } from "@/contexts/GoBusinessConfigContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { onSessionChanged } from "@/lib/sessionEvents";
import { CatalogPhotoButton } from "./CatalogPhotoButton";
import { organizeCatalogCategories, confirmCatalogImport, type CatalogCategoryInput } from "@/data/catalogImport";
import { assignCatalogMenuImportOrder, assignCatalogMenuOrder, groupCatalogMenuProducts, catalogCategoryConfirmed } from "@/data/catalogMenu";

const activityStyleBase = {};

type Catalog = { items: BookableItem[]; relations: CatalogAssociation[] };
const empty: Catalog = { items: [], relations: [] };
const sameName = (a: string, b: string) => a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase();

/** The existing catalogue is read once for the whole service step. */
export function useServiceComplementCatalog(businessId: string | undefined, demo: boolean, enabled: boolean) {
  const { demo: store } = useBusinessConfig();
  const local = demo && store?.businessId === businessId ? store : undefined;
  const [catalog, setCatalog] = useState<Catalog>(empty);
  const [loading, setLoading] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const generation = useRef(0), accountEpoch = useRef(0), scope = useRef(businessId), queue = useRef<Promise<unknown>>(Promise.resolve());
  scope.current = businessId;
  useEffect(() => onSessionChanged(() => { accountEpoch.current++; generation.current++; setCatalog(empty); setError(""); }), []);
  const read = useCallback(async (): Promise<Catalog> => {
    if (!businessId || demo && !local || !demo && !isCloudId(businessId)) throw Error("Guarda primero la empresa para añadir productos asociados.");
    const ticket = ++generation.current, epoch = accountEpoch.current;
    setLoading(true);
    try {
      const [items, relations] = await Promise.all([
        local ? createDemoBookingRepository(local).getCatalogItems(businessId) : getOwnedBookableItems(businessId),
        local ? createDemoBookingRepository(local).manageAssociations("list") : manageAssociations<CatalogAssociation[]>(businessId, "list"),
      ]);
      if (scope.current !== businessId || epoch !== accountEpoch.current) throw Error("La cuenta o empresa cambió; vuelve a abrir sus servicios.");
      const next = { items: items.filter(item => item.businessId === businessId), relations: relations.filter(edge => edge.business_id === businessId) };
      if (ticket === generation.current) setCatalog(next);
      return next;
    } finally { if (scope.current === businessId && ticket === generation.current) setLoading(false); }
  }, [businessId, demo, local]);
  useEffect(() => {
    generation.current++; setCatalog(empty); setError("");
    const epoch = accountEpoch.current;
    if (enabled && businessId) void read().catch(e => { if (epoch === accountEpoch.current) setError(e instanceof Error ? e.message : String(e)); });
  }, [enabled, businessId, read]);
  useEffect(() => { if (!enabled || !local) return; return local.subscribe(() => {
    const epoch = accountEpoch.current;
    void read().catch(e => { if (epoch === accountEpoch.current) setError(e instanceof Error ? e.message : String(e)); });
  }); }, [enabled, local, read]);
  const mutate = useCallback((work: (fresh: Catalog) => Promise<void>): Promise<void> => {
    const operation = queue.current.then(async () => {
      const current = businessId, epoch = accountEpoch.current;
      setBusy(true); setError("");
      try {
        const fresh = await read();
        if (scope.current !== current || epoch !== accountEpoch.current) throw Error("La cuenta o empresa cambió; no se guardó el producto.");
        await work(fresh);
        if (scope.current === current) await read();
      } catch (e) { if (scope.current === current && epoch === accountEpoch.current) setError(e instanceof Error ? e.message : String(e)); throw e; }
      finally { if (scope.current === current) setBusy(false); }
    });
    queue.current = operation.catch(() => {});
    return operation;
  }, [businessId, read]);
  const associate = (operation: "create" | "delete", input: object) => local
    ? createDemoBookingRepository(local).manageAssociations(operation, input)
    : manageAssociations(businessId!, operation, input);
  const saveProduct = (item: BookableItem) => local ? createDemoBookingRepository(local).saveCatalogProduct(item) : saveBookableItem(item);
  const createProduct = async (item: Omit<BookableItem, "id">): Promise<string> => {
    if (local) {
      const id = `${businessId}_product_${Date.now()}_${Math.random().toString(36).slice(2)}`;
      await createDemoBookingRepository(local).saveCatalogProduct({ ...item, id });
      return id;
    }
    return (await createBookableItem(item)).id;
  };
  return { ...catalog, businessId, demo: !!local, loading, busy, error, mutate, associate, saveProduct, createProduct,
    transformProducts:local?(update:(items:BookableItem[])=>BookableItem[])=>local.transformConfig(config=>({...config,catalogProducts:update(config.catalogProducts??[])})):undefined };
}

type CatalogController = ReturnType<typeof useServiceComplementCatalog>;

function ProductRow({ id, serviceName, initialName, initialPrice, initialPhotoUri, initialPhotoUris, initialCategory, initialDescription, showCategory=false, photoBusinessId, demo, onSave, onDelete }: {
  id: string; serviceName: string; initialName?: string; initialPrice?: number; initialPhotoUri?: string; initialPhotoUris?:string[];
  initialCategory?:string; initialDescription?:string; showCategory?:boolean; photoBusinessId?: string; demo: boolean;
  onSave: (name: string, price: string, photoUri?: string,photoUris?:string[],category?:string,description?:string) => Promise<void>; onDelete: () => Promise<void> | void;
}) {
  const { lang } = useLanguage();
  const label = (es: string, en: string) => lang === "en" ? en : es;
  const [name, setName] = useState(initialName ?? ""), [price, setPrice] = useState(initialPrice === undefined ? "" : initialPrice.toFixed(2));
  const [category,setCategory]=useState(initialCategory??""),[description,setDescription]=useState(initialDescription??"");
  const {demo:photoStore}=useBusinessConfig();
  const [photoUris,setPhotoUris]=useState(initialPhotoUris);
  const [photoUri, setPhotoUri] = useState(initialPhotoUri);
  const [saving, setSaving] = useState(false), [error, setError] = useState("");
  const latest = useRef({ name, price, photoUri, photoUris,category,description }); latest.current = { name, price, photoUri, photoUris,category,description };
  const saved = useRef(initialName === undefined ? "" : JSON.stringify([initialName, initialPrice?.toFixed(2), initialPhotoUri,initialPhotoUris,initialCategory??"",initialDescription??""]));
  useEffect(()=>{
    const draft=latest.current;
    if(JSON.stringify([draft.name.trim(),draft.price,draft.photoUri,draft.photoUris,draft.category.trim(),draft.description])!==saved.current)return;
    const next={name:initialName??"",price:initialPrice===undefined?"":initialPrice.toFixed(2),photoUri:initialPhotoUri,photoUris:initialPhotoUris,category:initialCategory??"",description:initialDescription??""};
    latest.current=next;saved.current=JSON.stringify([next.name,next.price,next.photoUri,next.photoUris,next.category,next.description]);
    setName(next.name);setPrice(next.price);setPhotoUri(next.photoUri);setPhotoUris(next.photoUris);setCategory(next.category);setDescription(next.description);
  },[initialName,initialPrice,initialPhotoUri,initialPhotoUris,initialCategory,initialDescription]);
  const commit = async () => {
    if (saving) return;
    const draft = latest.current;
    if (!draft.name.trim() && !draft.price.trim()) return;
    if (!draft.name.trim() || !draft.price.trim()) { setError(label("Completa nombre y precio.", "Enter a name and price.")); return; }
    const signature = JSON.stringify([draft.name.trim(), draft.price, draft.photoUri,draft.photoUris,draft.category.trim(),draft.description]);
    if (signature === saved.current) return;
    setSaving(true); setError("");
    try { await onSave(draft.name, draft.price, draft.photoUri,draft.photoUris,draft.category,draft.description); saved.current = signature; }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setSaving(false); }
  };
  return <View testID={`associated-product-${id}`} style={{ gap: 3 }}>
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
      <TextInput accessibilityLabel={label("Nombre del producto asociado de ", "Associated product name for ") + serviceName}
        value={name} editable={!saving} onChangeText={setName} onBlur={() => { void commit(); }} onSubmitEditing={() => { void commit(); }}
        placeholder={label("Producto", "Product")} placeholderTextColor="#6B7280" returnKeyType="done"
        style={{ flex: 1, minWidth: 72, minHeight: 44, color: "#111827", borderWidth: 1, borderColor: "#D1D5DB", borderRadius: 9, paddingHorizontal: 9, backgroundColor: "#FFFFFF" }} />
      {photoBusinessId && <CatalogPhotoButton id={id} businessId={photoBusinessId} title={name} type="product" photoUri={photoUri} photoUris={photoUris} demo={demo} ownerScope={photoStore?{document:photoStore.documentKey,ownerUserId:photoStore.ownerUserId}:undefined}
        onChange={(value,photos) => { latest.current = { ...latest.current, photoUri: value,photoUris:photos }; setPhotoUris(photos);setPhotoUri(value); if (initialName !== undefined) return commit(); }} />}
      <TextInput accessibilityLabel={label("Precio de ", "Price for ") + (name.trim() || serviceName)}
        value={price} editable={!saving} onChangeText={setPrice} onBlur={() => { void commit(); }} onSubmitEditing={() => { void commit(); }}
        keyboardType="decimal-pad" placeholder="0,00" placeholderTextColor="#6B7280" returnKeyType="done"
        style={{ width: 70, minHeight: 44, color: "#111827", textAlign: "right", borderWidth: 1, borderColor: "#D1D5DB", borderRadius: 9, paddingHorizontal: 5, backgroundColor: "#FFFFFF" }} />
      <Text style={{ color: "#111827" }}>€</Text>
      <GoPressable accessibilityRole="button" accessibilityLabel={label("Eliminar ", "Remove ") + (name.trim() || label("fila", "row"))}
        onPress={() => Promise.resolve(onDelete()).catch(e => setError(e instanceof Error ? e.message : String(e)))} disabled={saving} busy={saving}
        style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
        <Text style={{ color: "#6B7280", fontSize: 22 }}>×</Text>
      </GoPressable>
    </View>
    {showCategory&&<View style={{gap:5,marginTop:4}}>
      <TextInput accessibilityLabel={label("Categoría de ","Category for ")+(name.trim()||label("producto","product"))}
        value={category} editable={!saving} onChangeText={value=>{latest.current={...latest.current,category:value};setCategory(value);}} onBlur={()=>{void commit();}}
        placeholder={label("Categoría (opcional)","Category (optional)")} placeholderTextColor="#6B7280"
        style={{minHeight:42,color:"#111827",borderWidth:1,borderColor:"#D1D5DB",borderRadius:9,paddingHorizontal:9,backgroundColor:"#FFFFFF"}} />
      <TextInput accessibilityLabel={label("Descripción de ","Description for ")+(name.trim()||label("producto","product"))}
        value={description} editable={!saving} onChangeText={value=>{latest.current={...latest.current,description:value};setDescription(value);}} onBlur={()=>{void commit();}}
        placeholder={label("Descripción (opcional)","Description (optional)")} placeholderTextColor="#6B7280" multiline maxLength={1000}
        style={{minHeight:42,color:"#111827",borderWidth:1,borderColor:"#D1D5DB",borderRadius:9,paddingHorizontal:9,paddingVertical:8,backgroundColor:"#FFFFFF"}} />
    </View>}
    {!!error && <Text accessibilityRole="alert" style={{ color: "#B91C1C", fontSize: 12 }}>{error}</Text>}
  </View>;
}

export function ServiceAssociatedProducts({ serviceName, catalog, beforeSave }: {
  serviceName: string; catalog: CatalogController; beforeSave: () => Promise<void>;
}) {
  const {color:activityColor,foreground:activityForeground} = useBusinessActivityPresentation(activityStyleBase);

  const { lang } = useLanguage();
  const label = (es: string, en: string) => lang === "en" ? en : es;
  const [drafts, setDrafts] = useState<string[]>([]);
  useEffect(() => onSessionChanged(() => setDrafts([])), []);
  const matching = catalog.items.find(item => item.catalogKind !== "product" && sameName(item.title, serviceName));
  const source = matching;
  const edges = catalog.relations.filter(edge => edge.source_id === source?.id && edge.mode === "optional" && edge.active
    && catalog.items.some(item => item.id === edge.target_id && item.catalogKind === "product"))
    .sort((a, b) => (a.sort_order ?? Number.MAX_SAFE_INTEGER) - (b.sort_order ?? Number.MAX_SAFE_INTEGER));
  const save = async (id: string | null, draftId: string | null, name: string, price: string, photoUri?: string, photoUris?:string[]) => {
    const title = name.trim(), value = parseEuroSupplement(price);
    if (!title) throw Error(label("Escribe el nombre del producto.", "Enter the product name."));
    await beforeSave();
    await catalog.mutate(async fresh => {
      const root = fresh.items.find(item => item.catalogKind !== "product" && sameName(item.title, serviceName));
      if (!root) throw Error(label("El servicio aún se está guardando. Inténtalo de nuevo.", "The service is still being saved. Try again."));
      const current = id ? fresh.relations.find(edge => edge.id === id && edge.source_id === root.id) : undefined;
      if (id && !current) throw Error(label("El producto cambió. Vuelve a abrir la ficha.", "The product changed. Reopen the service."));
      const duplicate = fresh.relations.some(edge => edge.id !== id && edge.source_id === root.id && edge.active
        && fresh.items.some(item => item.id === edge.target_id && sameName(item.title, title)));
      if (duplicate) throw Error(label("Ese producto ya está asociado a este servicio.", "That product is already associated with this service."));
      if (current) {
        const item = fresh.items.find(row => row.id === current.target_id && row.catalogKind === "product");
        if (!item || item.businessId !== root.businessId) throw Error(label("Producto no disponible.", "Product unavailable."));
        if (fresh.relations.some(edge => edge.id !== current.id && edge.target_id === item.id && edge.active)
          && (item.title !== title || item.price !== value))
          throw Error(label("Producto compartido: edítalo en el catálogo general.", "Shared product: edit it in the main catalogue."));
        await catalog.saveProduct({ ...item, title, price: value, ...(photoUri !== undefined ? { photoUri,photoUris } : {}) });
      } else {
        const orphan = fresh.items.find(item => item.catalogKind === "product" && item.businessId === root.businessId
          && item.catalogMetadata?.goAddonFor === root.id && sameName(item.title, title) && item.price === value
          && !fresh.relations.some(edge => edge.target_id === item.id));
        const targetId = orphan?.id ?? await catalog.createProduct({ businessId: root.businessId, title, type: "product", catalogKind: "product",
          durationMinutes: 0, price: value, currency: "EUR", customerCapacity: 1, unitQuantity: 1,
          paymentRequired: false, active: true, visible: true, catalogMetadata: { goAddonFor: root.id }, ...(photoUri !== undefined ? { photoUri,photoUris } : {}) });
        await catalog.associate("create", { sourceId: root.id, targetId, mode: "optional" });
      }
    });
    if (draftId) setDrafts(current => current.filter(value => value !== draftId));
  };
  const remove = async (edge: CatalogAssociation) => {
    await catalog.mutate(async fresh => {
      const current = fresh.relations.find(row => row.id === edge.id && row.source_id === source?.id);
      if (!current) throw Error(label("El producto ya cambió. Reabre la ficha.", "The product changed. Reopen the service."));
      await catalog.associate("delete", { id: current.id, revision: current.revision });
    });
  };
  return <View style={{ gap: 5, paddingTop: 7 }}>
    <Text style={{ color: "#111827", fontSize: 13, fontWeight: "600" }}>{label("Productos asociados", "Associated products")}</Text>
    {edges.map(edge => {
      const item = catalog.items.find(row => row.id === edge.target_id)!;
      return <ProductRow key={edge.id} id={edge.id} serviceName={serviceName} initialName={item.title} initialPrice={item.price} initialPhotoUri={item.photoUri} initialPhotoUris={item.photoUris}
        photoBusinessId={catalog.businessId} demo={catalog.demo}
        onSave={(name, price, photoUri,photoUris) => save(edge.id, null, name, price, photoUri,photoUris)} onDelete={() => remove(edge)} />;
    })}
    {drafts.map(id => <ProductRow key={id} id={id} serviceName={serviceName}
      photoBusinessId={catalog.businessId} demo={catalog.demo}
      onSave={(name, price, photoUri,photoUris) => save(null, id, name, price, photoUri,photoUris)} onDelete={() => setDrafts(current => current.filter(value => value !== id))} />)}
    <TouchableOpacity testID="add-associated-product" accessibilityRole="button" accessibilityLabel={label("Añadir producto asociado a ", "Add associated product to ") + serviceName}
      onPress={() => setDrafts(current => [...current, `draft_${Date.now()}_${Math.random().toString(36).slice(2)}`])}
      style={{ width: 44, height: 44, borderWidth: 1, borderColor: "#D1D5DB", borderRadius: 9, alignItems: "center", justifyContent: "center" }}>
      <Text style={{ color: activityColor("#2563EB"), fontSize: 25, lineHeight: 30 }}>+</Text>
    </TouchableOpacity>
  </View>;
}

/** Products use the same catalogue repository and the same compact row as service complements. */
export function CatalogProductsEditor({catalog,beforeSave}:{catalog:CatalogController;beforeSave:()=>Promise<void>}){
  const [drafts,setDrafts]=useState<string[]>([]);
  const {demo:photoStore}=useBusinessConfig();
  const ownerScope=photoStore?{document:photoStore.documentKey,ownerUserId:photoStore.ownerUserId}:undefined;
  type ProposalRow={id:string;name:string;description:string;price:number;variant:string;expectedCategory:string;category:string;confirmed:boolean};
  const [manualReview,setManualReview]=useState(false);
  const [proposal,setProposal]=useState<ProposalRow[]>([]),[proposalOpen,setProposalOpen]=useState(false),[organizing,setOrganizing]=useState(false),[organizationError,setOrganizationError]=useState("");
  const organizationRequestId=useRef<string|undefined>(undefined);
  const proposalEpoch=useRef(0);
  useEffect(()=>{proposalEpoch.current++;setProposalOpen(false);setProposal([]);setOrganizationError("");organizationRequestId.current=undefined;
    return onSessionChanged(()=>{proposalEpoch.current++;setProposalOpen(false);setProposal([]);organizationRequestId.current=undefined;});
  },[catalog.businessId]);
  const products=catalog.items.filter(item=>item.catalogKind==="product"&&item.active!==false);
  const save=(item:BookableItem|undefined,id:string)=>(name:string,price:string,photoUri?:string,photoUris?:string[],category="",description="")=>catalog.mutate(async fresh=>{
    await beforeSave();const value=parseEuroSupplement(price),title=name.trim();
    const existing=item?fresh.items.find(v=>v.id===item.id):undefined;
    if(item&&!existing)throw Error("El catálogo cambió; vuelve a abrirlo.");
    if(fresh.items.some(v=>v.id!==item?.id&&sameName(v.title,title)&&v.catalogKind==="product"))throw Error("Ya existe un producto con ese nombre.");
    const categoryName=category.trim();
    const existingCategory=String(existing?.catalogMetadata?.category??"");
    const sameCategory=categoryName.normalize("NFKC").trim().toLocaleLowerCase("es")===existingCategory.normalize("NFKC").trim().toLocaleLowerCase("es");
    const sameCategoryOrder=Number.isInteger(existing?.catalogMetadata?.menuSectionOrder)&&Number.isInteger(existing?.catalogMetadata?.menuItemOrder);
    const existingMenu=fresh.items.filter(row=>row.catalogKind==="product"&&row.id!==existing?.id);
    const assigned=assignCatalogMenuImportOrder([{category:categoryName}],existingMenu.map(row=>({id:row.id,title:row.title,catalogMetadata:row.catalogMetadata})))[0];
    const sectionOrder=sameCategory&&sameCategoryOrder?Number(existing?.catalogMetadata?.menuSectionOrder):assigned.menuSectionOrder;
    const itemOrder=sameCategory&&sameCategoryOrder?Number(existing?.catalogMetadata?.menuItemOrder):assigned.menuItemOrder;
    const sourceOrder=sameCategory&&Number.isInteger(existing?.catalogMetadata?.menuSourceOrder)?Number(existing?.catalogMetadata?.menuSourceOrder):assigned.menuSourceOrder;
    const next={businessId:catalog.businessId!,title,price:value,description:description.trim(),type:"product",catalogKind:"product" as const,durationMinutes:0,customerCapacity:1,unitQuantity:1,currency:"EUR",priceKnown:true,paymentRequired:false,active:true,visible:true,
      catalogMetadata:{...existing?.catalogMetadata,category:categoryName,categoryConfirmed:!!categoryName,menuSectionOrder:sectionOrder,menuItemOrder:itemOrder,menuSourceOrder:sourceOrder},
      ...(photoUri!==undefined?{photoUri,photoUris}:{})};
    if(existing)await catalog.saveProduct({...existing,...next});else{await catalog.createProduct(next);setDrafts(current=>current.filter(v=>v!==id));}
  });
  const organize=async()=>{
    if(organizing||!catalog.businessId)return;
    const candidates=products.filter(item=>!catalogCategoryConfirmed(item)).slice(0,40);
    if(!candidates.length){setOrganizationError("Todos los productos ya tienen una categoría confirmada.");return;}
    setOrganizing(true);setOrganizationError("");
    const epoch=proposalEpoch.current;
    try{
      const inputs:CatalogCategoryInput[]=candidates.map(item=>({id:item.id,name:item.title,description:(item.description??"").slice(0,300)}));
      organizationRequestId.current??="xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g,c=>{const n=Math.floor(Math.random()*16);return(c==="x"?n:n&3|8).toString(16);});
      const suggestions=await organizeCatalogCategories(catalog.businessId,inputs,true,ownerScope,organizationRequestId.current);
      if(epoch!==proposalEpoch.current)return;
      organizationRequestId.current=undefined;
      setManualReview(false);
      const categories=new Map<string,ProposalRow[]>();
      for(const row of suggestions){const item=candidates.find(value=>value.id===row.id)!,key=row.category.normalize("NFKC").trim().toLocaleLowerCase("es"),group=categories.get(key)??[];
        group.push({id:item.id,name:item.title,description:item.description??"",price:item.price,variant:String(item.catalogMetadata?.variant??""),expectedCategory:String(item.catalogMetadata?.category??""),category:row.category,confirmed:catalogCategoryConfirmed(item)});categories.set(key,group);}
      setProposal([...categories.values()].flat());
      setProposalOpen(true);
    }catch(error){if(epoch===proposalEpoch.current)setOrganizationError(error instanceof Error?error.message:"GO IA no pudo proponer categorías. No se guardó nada.");}
    finally{setOrganizing(false);}
  };
  const editCategories=()=>{
    setManualReview(true);setOrganizationError("");
    setProposal(groupCatalogMenuProducts(products).flatMap(group=>group.items.map(item=>({id:item.id,name:item.title,
      description:item.description??"",price:item.price,variant:String(item.catalogMetadata?.variant??""),
      expectedCategory:String(item.catalogMetadata?.category??""),category:String(item.catalogMetadata?.category??""),confirmed:catalogCategoryConfirmed(item)}))));
    setProposalOpen(true);
  };
  const proposalGroups=proposal.reduce<{category:string;rows:ProposalRow[]}[]>((groups,row)=>{const category=row.category.trim(),last=groups.at(-1);if(last?.category===category)last.rows.push(row);else groups.push({category,rows:[row]});return groups;},[]);
  const moveProposalGroup=(rowId:string,delta:-1|1)=>{
    const from=proposalGroups.findIndex(group=>group.rows.some(row=>row.id===rowId)),to=from+delta;
    if(from<0||to<0||to>=proposalGroups.length)return;
    const groups=[...proposalGroups];[groups[from],groups[to]]=[groups[to],groups[from]];setProposal(groups.flatMap(group=>group.rows));
  };
  const applyProposal=async()=>{
    if(!catalog.businessId||!proposal.length)return;
    const confirmedProducts=products.filter(item=>catalogCategoryConfirmed(item));
    const draftPositions=proposal.map(row=>({id:row.id,category:row.category.trim()}));
    const positions=manualReview?assignCatalogMenuOrder(draftPositions):assignCatalogMenuImportOrder(draftPositions,confirmedProducts.map(item=>({
      id:item.id,title:item.title,catalogMetadata:item.catalogMetadata,
    })));
    if(positions.some(row=>!row.category.trim())){setOrganizationError("Completa todas las categorías antes de aplicar.");return;}
    const currentById=new Map(products.map(item=>[item.id,item]));
    const rows=positions.map((position,index)=>{
      const draft=proposal[index],item=currentById.get(draft.id);
      if(!item||item.title!==draft.name||item.price!==draft.price||(item.description??"")!==draft.description
        ||String(item.catalogMetadata?.variant??"")!==draft.variant||item.active===false||item.catalogKind!=="product"
        ||catalogCategoryConfirmed(item)!==draft.confirmed||!manualReview&&catalogCategoryConfirmed(item)||String(item.catalogMetadata?.category??"")!==draft.expectedCategory)
        throw Error("El catálogo cambió mientras revisabas la propuesta. No se aplicaron categorías.");
      return{name:item.title,description:item.description??"",price:item.price,duration:0,capacity:1 as const,kind:"product" as const,
        category:position.category.trim(),variant:String(item.catalogMetadata?.variant??""),updateName:item.title,
        menuSectionOrder:position.menuSectionOrder,menuItemOrder:position.menuItemOrder,menuSourceOrder:position.menuSourceOrder,
        categoryConfirmed:position.category.trim().normalize("NFKC").toLocaleLowerCase("es")!=="pendiente de revisar",
        organizeSuggestion:true,menuMetadataOnly:true,targetId:item.id,manualCategoryReview:manualReview,
        expectedCategory:draft.expectedCategory,expectedPrice:draft.price,expectedDescription:draft.description,expectedVariant:draft.variant};
    });
    await catalog.mutate(async fresh=>{
      for(const row of proposal){const item=fresh.items.find(value=>value.id===row.id);if(!item||item.title!==row.name||item.price!==row.price
        ||(item.description??"")!==row.description||String(item.catalogMetadata?.variant??"")!==row.variant||item.active===false||item.catalogKind!=="product"
        ||catalogCategoryConfirmed(item)!==row.confirmed||!manualReview&&catalogCategoryConfirmed(item)||String(item.catalogMetadata?.category??"")!==row.expectedCategory)
        throw Error("El catálogo cambió mientras revisabas la propuesta. No se aplicaron categorías.");}
      if(catalog.demo){
        if(!catalog.transformProducts)throw Error("No se pudo comprobar el catálogo central.");
        await catalog.transformProducts(current=>{
          if(proposal.some(row=>!current.some(item=>item.id===row.id)))throw Error("El catálogo cambió; vuelve a revisar las categorías.");
          return current.map(existing=>{
          const index=proposal.findIndex(item=>item.id===existing.id);if(index<0)return existing;
          const row=rows[index],expected=proposal[index];
          if(existing.title!==expected.name||existing.price!==expected.price||(existing.description??"")!==expected.description
            ||String(existing.catalogMetadata?.variant??"")!==expected.variant||existing.active===false
            ||String(existing.catalogMetadata?.category??"")!==expected.expectedCategory||catalogCategoryConfirmed(existing)!==expected.confirmed)
            throw Error("El catálogo cambió; vuelve a revisar las categorías.");
          return {...existing,catalogMetadata:{...existing.catalogMetadata,category:row.category,
            menuSectionOrder:row.menuSectionOrder,menuItemOrder:row.menuItemOrder,menuSourceOrder:row.menuSourceOrder,categoryConfirmed:row.categoryConfirmed}};
          });
        });
      }else await confirmCatalogImport(catalog.businessId!,rows);
    });
    setProposalOpen(false);setProposal([]);setOrganizationError("");
  };
  return <View style={{gap:6,paddingTop:10}}><Text style={{fontWeight:"700",color:"#111827"}}>Productos y carta</Text>
    {products.map(item=><ProductRow key={item.id} id={item.id} serviceName="catálogo" initialName={item.title} initialPrice={item.price} initialPhotoUri={item.photoUri} initialPhotoUris={item.photoUris}
      initialCategory={String(item.catalogMetadata?.category??"")} initialDescription={item.description} showCategory photoBusinessId={catalog.businessId} demo={catalog.demo} onSave={save(item,item.id)}
      onDelete={()=>catalog.mutate(()=>catalog.saveProduct({...item,active:false,visible:false}))}/>)}
    {drafts.map(id=><ProductRow key={id} id={id} serviceName="catálogo" showCategory photoBusinessId={catalog.businessId} demo={catalog.demo} onSave={save(undefined,id)} onDelete={()=>setDrafts(v=>v.filter(x=>x!==id))}/>)}
    <GoPressable testID="catalog-product-manual" onPress={()=>setDrafts(v=>[...v,Date.now().toString()+Math.random()])} style={{minHeight:44,justifyContent:"center"}}><Text style={{fontWeight:"700",color:"#111827"}}>+ Añadir producto manualmente</Text></GoPressable>
    {!!products.length&&<GoPressable testID="catalog-edit-categories" disabled={catalog.busy||organizing} onPress={editCategories} style={{minHeight:44,justifyContent:"center"}}><Text style={{fontWeight:"700",color:"#111827"}}>Editar y ordenar categorías</Text></GoPressable>}
    {products.some(item=>!catalogCategoryConfirmed(item))&&<View style={{gap:4}}>
      <Text style={{fontSize:12,color:"#4B5563"}}>Al pulsar «Organizar con GO IA», autorizas enviar los nombres y descripciones de hasta 40 productos para proponer categorías. Los demás quedan intactos; no se guarda nada hasta que revises y apliques.</Text>
      <GoPressable testID="catalog-organize-ai" disabled={organizing||catalog.busy} busy={organizing} onPress={organize} style={{minHeight:46,justifyContent:"center",alignItems:"center",borderRadius:10,backgroundColor:"#FFF7D6",borderWidth:1,borderColor:"#D7AE36"}}><Text style={{fontWeight:"800",color:"#654E0B"}}>Organizar con GO IA</Text></GoPressable>
    </View>}
    {!!organizationError&&<Text accessibilityRole="alert" testID="catalog-organize-error" style={{color:"#B91C1C"}}>{organizationError}</Text>}
    {catalog.loading&&<Text>Recuperando catálogo…</Text>}{!!catalog.error&&<Text accessibilityRole="alert" style={{color:"#B91C1C"}}>{catalog.error}</Text>}
    <Modal visible={proposalOpen} transparent animationType="fade" onRequestClose={()=>{if(!catalog.busy)setProposalOpen(false);}} accessibilityViewIsModal>
      <View style={{flex:1,justifyContent:"center",backgroundColor:"#0009",padding:14}}><View style={{maxHeight:"92%",backgroundColor:"#FFFFFF",borderRadius:16,padding:14,gap:8}}>
        <Text accessibilityRole="header" style={{fontSize:18,fontWeight:"800",color:"#111827"}}>{manualReview?"Editar categorías":"Revisar categorías propuestas"}</Text>
        <Text style={{fontSize:12,color:"#4B5563"}}>Puedes crear o renombrar categorías, cambiar la categoría de cada producto y ordenar los grupos. Aplica al terminar de revisar.</Text>
        <ScrollView keyboardShouldPersistTaps="handled" style={{flexGrow:0}} contentContainerStyle={{gap:6}}>
          {proposalGroups.map((group,index)=><View key={group.rows[0].id} testID={`catalog-proposal-group-${index}`} style={{borderTopWidth:index?1:0,borderColor:"#E5E7EB",paddingTop:6}}>
            <View style={{flexDirection:"row",alignItems:"center",gap:4}}><TextInput accessibilityLabel={`Nombre de categoría ${index+1}`} value={group.category}
              onChangeText={value=>setProposal(current=>current.map(candidate=>group.rows.some(row=>row.id===candidate.id)?{...candidate,category:value}:candidate))}
              maxLength={80} style={{flex:1,minHeight:44,fontSize:14,fontWeight:"800",color:"#172B4D"}}/>
              <GoPressable testID={`catalog-proposal-up-${index}`} accessibilityLabel="Subir categoría" disabled={index===0} onPress={()=>moveProposalGroup(group.rows[0].id,-1)} style={{minWidth:44,minHeight:44,alignItems:"center",justifyContent:"center"}}><Text style={{fontSize:20,color:index===0?"#9CA3AF":"#172B4D"}}>↑</Text></GoPressable>
              <GoPressable testID={`catalog-proposal-down-${index}`} accessibilityLabel="Bajar categoría" disabled={index===proposalGroups.length-1} onPress={()=>moveProposalGroup(group.rows[0].id,1)} style={{minWidth:44,minHeight:44,alignItems:"center",justifyContent:"center"}}><Text style={{fontSize:20,color:index===proposalGroups.length-1?"#9CA3AF":"#172B4D"}}>↓</Text></GoPressable>
            </View>
            {group.rows.map(row=><View key={row.id} style={{paddingVertical:4,gap:3}}><Text style={{fontWeight:"600",color:"#111827"}}>{row.name}</Text>
              {!!row.description&&<Text numberOfLines={2} style={{fontSize:12,color:"#6B7280"}}>{row.description}</Text>}
              <TextInput testID={`catalog-proposal-category-${row.id}`} accessibilityLabel={`Categoría propuesta para ${row.name}`} value={row.category}
                onChangeText={value=>setProposal(current=>current.map(candidate=>candidate.id===row.id?{...candidate,category:value}:candidate))} maxLength={80}
                style={{minHeight:40,borderWidth:1,borderColor:"#D1D5DB",borderRadius:8,paddingHorizontal:9,color:"#111827"}} />
            </View>)}
          </View>)}
        </ScrollView>
        <View style={{flexDirection:"row",gap:8}}>
          <GoPressable testID="catalog-proposal-cancel" disabled={catalog.busy} onPress={()=>setProposalOpen(false)} style={{flex:1,minHeight:46,justifyContent:"center",alignItems:"center",borderRadius:9,borderWidth:1,borderColor:"#D1D5DB"}}><Text style={{fontWeight:"700",color:"#172B4D"}}>Cancelar</Text></GoPressable>
          <GoPressable testID="catalog-proposal-apply" busy={catalog.busy} disabled={catalog.busy} onPress={applyProposal} onActionError={error=>setOrganizationError(error instanceof Error?error.message:"No se confirmó el cambio de categorías.")} style={{flex:1,minHeight:46,justifyContent:"center",alignItems:"center",borderRadius:9,backgroundColor:"#D8792B"}}><Text style={{fontWeight:"800",color:"#FFFFFF"}}>Aplicar categorías</Text></GoPressable>
        </View>
        {!!organizationError&&<Text accessibilityRole="alert" style={{color:"#B91C1C"}}>{organizationError}</Text>}
      </View></View>
    </Modal>
  </View>;
}
