import React, { useContext, useEffect, useMemo, useRef, useState } from "react";
import { Alert, Keyboard, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { GoPressable } from "@/components/ui/GoPressable";
import { GoScreenModal } from "@/components/ui/GoScreenModal";
import { GoNavigationFloating } from "@/components/ui/GoNavigationFloating";
import { GoNavigationHand } from "@/components/ui/GoNavigationHand";
import { GoCloseButton } from "@/components/ui/GoCloseButton";
import { useAdminAccess } from "@/contexts/GoAdminAccessContext";
import { useGoView } from "@/contexts/GoViewContext";
import { useBusinessConfig } from "@/contexts/GoBusinessConfigContext";
import { createDemoBookingRepository } from "@/data/demoBookingRepository";
import { createRealisticBookingAdapter } from "@/data/realisticBookingAdapter";
import { createRealisticBookingStore } from "@/data/realisticBookingStore";
import { canPublishRealisticVersion, type RealisticBookingModel, type RealisticBookingDocument } from "@/data/realisticBookingContract";
import type { DemoBooking } from "@/data/businessDemoStore";
import type { BookableItem, SlotWithStatus } from "@/data/booking";
import type { SpatialAnchorV2 } from "@/components/espacios/spaceAssetContract";
import { loadPrivateCaptureSpaces, loadSpaceReconstructionJobs, openSpaceReconstructionModel,
  type PrivateCaptureSpace, type SpaceReconstructionJob } from "@/components/espacios/goSpaceGateway";
import { SpaceCapturePanel } from "@/components/espacios/SpaceCapturePanel";
import { PlanoEmpresaScreen } from "./PlanoEmpresaScreen";
import { realisticBookingDevSourceUrl } from "@/data/realisticBookingDevFixture";
import { RealisticResourceView } from "./RealisticResourceView";
import { RealisticContractSection } from "./RealisticContractSection";

let nextRealisticSession = 0;
type Tab = "servicio" | "modelos" | "recursos" | "cliente";
const uid = () => globalThis.crypto?.randomUUID?.() ?? "local-" + Date.now() + "-" + Math.random().toString(36).slice(2);
const today = () => { const d = new Date(); return [d.getFullYear(), String(d.getMonth()+1).padStart(2,"0"), String(d.getDate()).padStart(2,"0")].join("-"); };
const message = (e: unknown) => e instanceof Error ? e.message : "No se pudo completar. Puedes volver a intentarlo.";
type Availability = "available" | "occupied" | "unavailable" | "unknown";

/** DEV orchestration only. The existing viewer and booking repository own rendering and availability. */
export function RealisticBookingPanel({ onClose }: { onClose: () => void }) {
  const admin = useAdminAccess(), { demo } = useBusinessConfig();
  const scopeKey = useMemo(() => ++nextRealisticSession, [demo, admin.userId]);
  return <RealisticBookingSession key={scopeKey} onClose={onClose}/>;
}
function RealisticBookingSession({ onClose }: { onClose: () => void }) {
  const admin = useAdminAccess(), goView = useGoView(), { demo, config } = useBusinessConfig();
  const hand = useContext(GoNavigationHand), insets = useSafeAreaInsets();
  const allowed = __DEV__ && admin.allowed && admin.isOwner && !admin.checking && goView.isBusinessPreview && !!demo
    && !demo.serverBookings && demo.ownerUserId === admin.userId && config.businessId === demo.businessId;
  const live = useRef({ allowed, userId: admin.userId, businessId: demo?.businessId, demo });
  live.current = { allowed, userId: admin.userId, businessId: demo?.businessId, demo };
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const store = useMemo(() => demo && admin.userId ? createRealisticBookingStore({
    scope: { ownerUserId: admin.userId, businessId: demo.businessId }, storage: AsyncStorage,
    canUse: () => mounted.current && live.current.allowed && live.current.userId === demo.ownerUserId && live.current.businessId === demo.businessId && live.current.demo === demo,
    isAdmin: () => live.current.allowed,
    resourceIds: () => demo.getSnapshot().plan?.elements.filter(e=>e.reservable&&!e.demoArchived).map(e=>e.id) ?? [],
  }) : null, [demo, admin.userId]);
  const repository = useMemo(() => demo ? createDemoBookingRepository(demo) : null, [demo]);
  const adapter = useMemo(() => repository ? createRealisticBookingAdapter(repository) : null, [repository]);
  const [doc, setDoc] = useState<RealisticBookingDocument | null>(null);
  const [tab, setTab] = useState<Tab>("servicio"), [error, setError] = useState(""), [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false), operation = useRef(false);
  const [versionId, setVersionId] = useState<string | null>(null), [source, setSource] = useState<{versionId:string;url:string} | null>(null);
  const [resourceId, setResourceId] = useState<string | null>(null), [anchor, setAnchor] = useState<SpatialAnchorV2 | null>(null);
  const [floorName, setFloorName] = useState(""), [roomName, setRoomName] = useState(""), [zoneId, setZoneId] = useState("");
  const [spaces, setSpaces] = useState<PrivateCaptureSpace[]>([]), [jobs, setJobs] = useState<SpaceReconstructionJob[]>([]), [space, setSpace] = useState<PrivateCaptureSpace | null>(null);
  const [capture, setCapture] = useState(false), [plan, setPlan] = useState(false), [representation, setRepresentation] = useState<"plano"|"realista">("realista");
  const [services, setServices] = useState<BookableItem[]>([]), [serviceId, setServiceId] = useState("");
  const [date, setDate] = useState(today), [people, setPeople] = useState("1"), [start, setStart] = useState("");
  const [allSlots, setAllSlots] = useState<Record<string, SlotWithStatus[]>>({}), [loadingSlots, setLoadingSlots] = useState(false);
  const [hold, setHold] = useState<DemoBooking | null>(null), [confirmed, setConfirmed] = useState<DemoBooking | null>(null);
  const [bookingRevision, setBookingRevision] = useState(0);
  const generation = useRef(0), slotGeneration = useRef(0), sourceGeneration = useRef(0);
  const sourceRequest = useRef<{versionId:string;promise:Promise<void>} | null>(null);
  const run = async (action: () => Promise<unknown>) => {
    if (!mounted.current || operation.current || !live.current.allowed) return;
    operation.current = true; setBusy(true); setError(""); setNotice("");
    try { await action(); } catch (e) { if (mounted.current && live.current.allowed) setError(message(e)); }
    finally { operation.current = false; if (mounted.current) setBusy(false); }
  };
  useEffect(() => {
    setDoc(null); setSource(null); setSpaces([]); setJobs([]); setHold(null); setConfirmed(null);
    if (!allowed || !store || !repository || !demo) return;
    const token = ++generation.current;
    const unsub = store.subscribe(() => { if (mounted.current && token === generation.current && live.current.allowed) setDoc(store.getSnapshot()); });
    const unbook = demo.subscribe(() => { if (live.current.allowed) setBookingRevision(n => n+1); });
    void store.load().catch(e => { if (token === generation.current && live.current.allowed) setError(message(e)); });
    void repository.getBookableItems(demo.businessId).then(items => { if (token === generation.current && live.current.allowed) { setServices(items); setServiceId(items[0]?.id ?? ""); } }).catch(e => { if (live.current.allowed) setError(message(e)); });
    return () => { generation.current++; unsub(); unbook(); };
  }, [store, repository, demo, allowed]);
  const resources = (allowed ? demo?.getSnapshot().plan?.elements ?? [] : []).filter(e => !e.demoArchived);
  const resourceSignature = JSON.stringify(resources.map(e => [e.id,e.reservable,e.status,e.capacity]));
  const selectedModel = doc?.versions.find(v => v.versionId === versionId) ?? null;
  const publishedModel = doc?.versions.find(v => v.versionId === doc.activeVersionId) ?? null;
  const customerModel = doc && publishedModel && !canPublishRealisticVersion(doc,publishedModel.versionId,resources.filter(e=>e.reservable).map(e=>e.id),true) ? publishedModel : null;
  const model = tab === "cliente" ? customerModel : selectedModel;
  const bindings = doc?.bindings.filter(b => b.modelVersionId === model?.versionId) ?? [];
  const selectedSlots = resourceId ? allSlots[resourceId] ?? [] : [];
  const availability = Object.fromEntries(resources.map(e => {
    if (!e.reservable || ["bloqueado","mantenimiento","ocupado"].includes(e.status)) return [e.id,"unavailable"];
    const slot = allSlots[e.id]?.find(s => s.startDatetime === start);
    return [e.id, !slot ? "unknown" : slot.isAvailable ? "available" : "occupied"];
  })) as Record<string, Availability>;
  useEffect(() => {
    const token = ++slotGeneration.current; setAllSlots({});
    if (!allowed || tab !== "cliente" || !adapter || !demo || !serviceId || !/^\d{4}-\d{2}-\d{2}$/.test(date)) { setLoadingSlots(false); return; }
    setLoadingSlots(true);
    void Promise.all(resources.filter(e => e.reservable).map(async e => {
      const result = await adapter.getSlots({ businessId: demo.businessId, elementId: e.id, bookableItemId: serviceId, dateISO: date, peopleCount: Number(people) });
      return [e.id, result.status === "ready" ? result.slots : []] as const;
    })).then(rows => { if (token === slotGeneration.current && live.current.allowed) setAllSlots(Object.fromEntries(rows)); })
      .catch(e => { if (token === slotGeneration.current && live.current.allowed) setError(message(e)); })
      .finally(() => { if (token === slotGeneration.current) setLoadingSlots(false); });
    return () => { slotGeneration.current++; };
  }, [allowed, tab, adapter, demo, serviceId, date, people, resourceSignature, bookingRevision]);
  useEffect(() => { setStart(""); setHold(null); setConfirmed(null); }, [serviceId,date,people]);
  useEffect(() => { setConfirmed(null); }, [resourceId,start]);
  const loadSource = (m: RealisticBookingModel): Promise<void> => {
    if (sourceRequest.current?.versionId === m.versionId) return sourceRequest.current.promise;
    const token = ++sourceGeneration.current, userId = admin.userId, businessId = demo?.businessId;
    const current = () => mounted.current && live.current.allowed && live.current.userId === userId && live.current.businessId === businessId && token === sourceGeneration.current;
    setSource(null);
    const promise = (async () => {
      if (m.assetRef) {
        if (current()) setSource({versionId:m.versionId,url:realisticBookingDevSourceUrl()});
        return;
      }
      if (!m.jobId || !admin.userId) throw Error("Falta la referencia del archivo privado.");
      const result = await openSpaceReconstructionModel(admin.userId,m.spaceId,m.jobId);
      if (!current()) return;
      if (result.versionId !== m.versionId) throw Error("El archivo ha cambiado de versión. Revisa la correspondencia antes de usarlo.");
      setSource({versionId:m.versionId,url:result.modelUrl});
    })();
    sourceRequest.current = {versionId:m.versionId,promise};
    void promise.finally(() => { if (sourceRequest.current?.promise === promise) sourceRequest.current = null; }).catch(() => {});
    return promise;
  };
  const modelVersion = model?.versionId;
  useEffect(() => {
    setSource(null); setAnchor(null);
    if (allowed && model) void loadSource(model).catch(e => { if (mounted.current && live.current.allowed) setError(message(e)); });
    else sourceGeneration.current++;
    return () => { sourceGeneration.current++; sourceRequest.current = null; };
  }, [modelVersion, allowed]);
  const button = (label: string, action: () => void | Promise<unknown>, selected = false, disabled = false) =>
    <GoPressable accessibilityRole="button" disabled={busy || disabled} onPress={action} style={[s.button, selected && s.selected]}><Text style={[s.buttonText,selected && s.selectedText]}>{label}</Text></GoPressable>;
  const selectResource = (id: string) => {
    if (hold) { setError("Confirma o libera el horario retenido antes de cambiar de recurso."); return; }
    setResourceId(id); setAnchor(null);
  };
  const publish = () => Alert.alert("Publicación de prueba", "Solo se habilita la vista de cliente de esta cuenta DEV. No publica archivos en Internet ni contrata el servicio real.", [
    {text:"Cancelar",style:"cancel"},
    {text:"Autorizar prueba",onPress:()=>{ void run(async () => { if (!store || !model || !doc) return;
      await store.publishVersion(model.versionId,{authorized:true,resourceIds:resources.filter(e=>e.reservable).map(e=>e.id)},doc.revision); setNotice("Versión autorizada en DEV."); }); }},
  ]);
  if (!allowed || !store || !demo || !repository || !adapter) return <GoScreenModal visible onRequestClose={onClose}><View style={[s.page,{paddingTop:insets.top+24}]}><Text style={s.title}>Modo realista 3D · DEV</Text><Text>La prueba está disponible en una empresa de prueba local, desde la vista Empresa de una cuenta propietaria ADMIN. Las empresas registradas conservan su plano habitual.</Text>{button("Volver",onClose)}</View></GoScreenModal>;
  return <GoScreenModal visible onRequestClose={onClose}><KeyboardAvoidingView behavior={Platform.OS==="ios"?"padding":"height"} style={[s.page,{paddingTop:insets.top+8,paddingBottom:insets.bottom}]}>
    <Text style={s.title}>Modo realista 3D</Text><Text style={s.caption}>{config.businessName} · DEV sin cargos</Text>
    <View style={s.row}>{(["servicio","modelos","recursos","cliente"] as Tab[]).map(t=><React.Fragment key={t}>{button(t==="cliente"?"Vista cliente":t[0].toUpperCase()+t.slice(1),()=>setTab(t),t===tab)}</React.Fragment>)}</View>
    {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}{!!notice && <Text accessibilityLiveRegion="polite" style={s.caption}>{notice}</Text>}
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[s.content,hand==="left"?{paddingLeft:76}:{paddingRight:76}]}>
      {!doc ? <Text>Cargando configuración…</Text> : tab==="servicio" ? <RealisticContractSection document={doc} store={store} isAdmin onError={setError}/> : tab==="modelos" ? <>
        <Text style={s.heading}>Plantas y zonas</Text><View style={s.row}><TextInput accessibilityLabel="Planta" placeholder="Planta" style={s.input} value={floorName} onChangeText={setFloorName}/><TextInput accessibilityLabel="Estancia o zona" placeholder="Estancia / terraza" style={s.input} value={roomName} onChangeText={setRoomName}/></View>
        {button("Guardar zona",()=>run(async()=>{ await store.updateZones([...doc.zones,{id:uid(),floorName:floorName.trim(),roomName:roomName.trim()}],doc.revision);setFloorName("");setRoomName(""); }))}
        <View style={s.row}>{doc.zones.map(z=><React.Fragment key={z.id}>{button(z.floorName+" · "+z.roomName,()=>setZoneId(z.id),zoneId===z.id)}</React.Fragment>)}</View>
        <Text style={s.caption}>Biblioteca privada de tu cuenta. Ninguna captura se asigna al negocio sin confirmación.</Text>
        {button("Capturas privadas existentes",()=>run(async()=>{ const rows=await loadPrivateCaptureSpaces(admin.userId!);if(mounted.current && live.current.allowed)setSpaces(rows); }))}
        {spaces.map(p=><View key={p.id}>{button(p.name,()=>run(async()=>{ setJobs([]);setSpace(p);const rows=await loadSpaceReconstructionJobs(admin.userId!,p.id);if(mounted.current && live.current.allowed)setJobs(rows); }),space?.id===p.id)}</View>)}
        {jobs.map(j=><View key={j.id}><Text style={s.caption}>{new Date(j.created_at).toLocaleDateString()} · {j.state}</Text>{j.result_media_id && button("Vincular modelo conservado",()=>run(async()=>{
          if(!space)return;
          const accepted=await new Promise<boolean>(resolve=>Alert.alert("Vincular a esta empresa",space.name+" → "+config.businessName+". El archivo original seguirá privado; no se copiarán profesionales ni recursos de otro negocio.",[{text:"Cancelar",style:"cancel",onPress:()=>resolve(false)},{text:"Vincular",onPress:()=>resolve(true)}],{cancelable:true,onDismiss:()=>resolve(false)}));
          if(!accepted||!mounted.current||!live.current.allowed)return;const result=await openSpaceReconstructionModel(admin.userId!,space.id,j.id);if(!mounted.current || !live.current.allowed)return;
          const existing=doc.versions.find(v=>v.versionId===result.versionId);
          if(!existing)await store.saveVersion({id:uid(),spaceId:space.id,versionId:result.versionId,jobId:j.id,label:space.name,zoneId:zoneId||undefined,state:"revision",authorized:false,createdAt:new Date().toISOString()},doc.revision);
          setVersionId(result.versionId);setSource({versionId:result.versionId,url:result.modelUrl});setTab("recursos");
        }))}</View>)}
        {button("Abrir captura GO Espacios",()=>setCapture(true))}
        <Text style={s.caption}>Grabación y archivos privados existentes. Nuevos procesamientos desactivados en esta prueba.</Text>
        {button("Geometría sintética para probar recursos",()=>run(async()=>{const id=uid();await store.saveVersion({id,spaceId:"test-room-"+id,versionId:"test-version-"+id,label:"Geometría de prueba · no reconstrucción",assetRef:"test-room-v1",zoneId:zoneId||undefined,state:"revision",authorized:false,createdAt:new Date().toISOString()},doc.revision);setVersionId("test-version-"+id);setTab("recursos");}))}
        {doc.versions.map(v=><View key={v.id} style={s.card}>{button(v.label,()=>{setVersionId(v.versionId);setTab("recursos");})}<Text>{v.state} · {doc.zones.find(z=>z.id===v.zoneId)?.roomName ?? "Sin zona asignada"}</Text></View>)}
      </> : tab==="recursos" ? <>
        <Text style={s.heading}>{model?.label ?? "Selecciona un modelo en Modelos"}</Text>
        <Text style={s.caption}>Elige el recurso original y mantén pulsada su superficie para vincularlo. La posición no certifica medidas.</Text>
        <RealisticResourceView model={model} sourceUrl={source?.versionId===model?.versionId?source?.url ?? null:null} resources={resources} bindings={bindings} mode="owner" selectedResourceId={resourceId} onSelectResource={selectResource} onAnchorPicked={setAnchor} onRetry={()=>model?loadSource(model):Promise.resolve()}/>
        {button("Reabrir archivo privado",()=>run(async()=>{if(model)await loadSource(model);}),false,!model)}
        {anchor && resourceId && button("Confirmar correspondencia de "+(resources.find(e=>e.id===resourceId)?.label ?? ""),()=>run(async()=>{
          if(!model)return;await store.saveBindings(model.versionId,[...bindings.filter(b=>b.resourceId!==resourceId),{resourceId,modelVersionId:model.versionId,anchor,reviewed:true}],doc.revision);setAnchor(null);setNotice("Punto revisado y conservado en esta versión.");
        }))}
        {bindings.map(b=><Text key={b.resourceId} style={s.caption}>✓ {resources.find(e=>e.id===b.resourceId)?.label ?? b.resourceId}</Text>)}
        {button("Autorizar versión para prueba cliente",publish,false,!model)}
      </> : <>
        <Text style={s.heading}>Reserva de prueba</Text><Text style={s.caption}>Mismos recursos, horarios y registros que el plano. No envía reservas a establecimientos reales.</Text>
        <View style={s.row}>{button("Plano convencional",()=>{setRepresentation("plano");setPlan(true);},representation==="plano")}{button("Modo realista",()=>setRepresentation("realista"),representation==="realista",!model)}</View>
        {representation==="realista" && <RealisticResourceView model={model} sourceUrl={source?.versionId===model?.versionId?source?.url ?? null:null} resources={resources} bindings={bindings} mode="customer" availability={availability} selectedResourceId={resourceId} onSelectResource={selectResource} onRetry={()=>model?loadSource(model):Promise.resolve()}/>}
        <View style={s.row}>{resources.map(e=><React.Fragment key={e.id}>{button(e.label,()=>selectResource(e.id),resourceId===e.id,!e.reservable)}</React.Fragment>)}</View>
        <View style={s.row}>{services.map(item=><React.Fragment key={item.id}>{button(item.title,()=>setServiceId(item.id),serviceId===item.id,!!hold)}</React.Fragment>)}</View>
        <View style={s.row}><TextInput accessibilityLabel="Fecha YYYY-MM-DD" placeholder="YYYY-MM-DD" style={s.input} editable={!hold} value={date} onChangeText={setDate}/><TextInput accessibilityLabel="Personas" style={[s.input,{maxWidth:80}]} keyboardType="number-pad" editable={!hold} value={people} onChangeText={setPeople}/></View>
        <Text style={s.caption}>{loadingSlots?"Consultando disponibilidad…":!resourceId?"Elige un recurso.":!selectedSlots.length?"No hay horarios disponibles para esta selección.":"Selecciona la hora."}</Text>
        <View style={s.row}>{selectedSlots.map(slot=><React.Fragment key={slot.startDatetime}>{button(slot.startDatetime.slice(11,16),()=>setStart(slot.startDatetime),start===slot.startDatetime,!slot.isAvailable||!!hold)}</React.Fragment>)}</View>
        <Text style={s.caption}>Verde: disponible · rojo: ocupado · gris: no reservable · sin hora: sin comprobar</Text>
        {!hold && button("Retener horario",()=>run(async()=>{const slot=selectedSlots.find(s=>s.startDatetime===start);if(!resourceId||!slot||!slot.isAvailable)throw Error("Elige un recurso y horario disponible.");
          const result=await adapter.createHold(resourceId,{businessId:demo.businessId,customerId:demo.ownerUserId,bookableItemId:serviceId,startDatetime:slot.startDatetime,endDatetime:slot.endDatetime,peopleCount:Number(people),unitsReserved:1});
          if(!mounted.current || !live.current.allowed)return;if(!result.ok)throw Error("El horario acaba de ocuparse. Elige otro.");setHold(result.booking);
        }),false,!start||!resourceId||!!confirmed||!selectedSlots.some(slot=>slot.startDatetime===start&&slot.isAvailable))}
        {hold && button("Confirmar reserva de prueba",()=>run(async()=>{const result=await adapter.confirmHold(hold.elementId!,hold);if(!mounted.current || !live.current.allowed)return;if(!result.ok)throw Error("No se pudo confirmar. Actualiza la disponibilidad.");setConfirmed(result.booking);setHold(null);setNotice("Reserva de prueba confirmada y guardada en el calendario del mismo motor.");}))}
        {hold && button("Liberar horario",()=>run(async()=>{ await repository.cancelBooking(hold.id);setHold(null);setNotice("Horario liberado. No se ha confirmado ninguna reserva."); }))}
        {confirmed && <Text style={s.card}>Confirmada · {confirmed.startDatetime.replace("T"," ")} · {resources.find(e=>e.id===confirmed.elementId)?.label} · {confirmed.id}</Text>}
        {button("Actualizar disponibilidad",()=>{setBookingRevision(n=>n+1);})}
      </>}
      {button("Ocultar teclado",()=>Keyboard.dismiss())}
    </ScrollView>
    <GoNavigationFloating screenKey="realistic-booking" vertical height={136} keyboardResponsive lockToHandedSide><GoCloseButton level="panel" accessibilityLabel="Atrás" onPress={onClose}/><GoCloseButton level="container" accessibilityLabel="Cerrar" onPress={onClose}/></GoNavigationFloating>
    {capture && <GoScreenModal visible onRequestClose={()=>setCapture(false)}><SpaceCapturePanel visible userId={admin.userId!} allowNewReconstruction={false} onClose={()=>setCapture(false)} onExit={()=>setCapture(false)} onGoAi={()=>Alert.alert("GO IA","Esta prueba no realiza consultas de pago.")}/></GoScreenModal>}
    {plan && <GoScreenModal visible onRequestClose={()=>setPlan(false)}><PlanoEmpresaScreen businessId={demo.businessId} businessName={config.businessName} onClose={()=>setPlan(false)} resourceSelection={{selectedId:resourceId,availability,onSelect:selectResource}}/></GoScreenModal>}
  </KeyboardAvoidingView></GoScreenModal>;
}
const s=StyleSheet.create({
  page:{flex:1,backgroundColor:"#fff",paddingHorizontal:12}, title:{fontSize:23,fontWeight:"800",color:"#18334c"},caption:{fontSize:13,color:"#52657a",marginVertical:6},
  row:{flexDirection:"row",flexWrap:"wrap",gap:6,alignItems:"center"},content:{paddingBottom:30,gap:10},
  button:{paddingHorizontal:12,paddingVertical:12,borderRadius:14,backgroundColor:"#eaf2fa",minHeight:44},selected:{backgroundColor:"#0b72c7"},
  buttonText:{fontSize:14,fontWeight:"700",color:"#193951"},selectedText:{color:"#fff"},input:{minWidth:100,flexGrow:1,borderWidth:1,borderColor:"#9faec0",borderRadius:10,padding:12,minHeight:44},
  heading:{fontSize:18,fontWeight:"800",color:"#193951"},error:{color:"#a51925",paddingVertical:8},card:{padding:12,borderWidth:1,borderColor:"#b6cadd",borderRadius:12},
});
