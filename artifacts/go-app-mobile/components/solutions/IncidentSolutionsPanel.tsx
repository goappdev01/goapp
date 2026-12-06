import {GoScreenModal as Modal} from "@/components/ui/GoScreenModal";
import {SpaceSolutionsHeading} from '../espacios/SpaceSingleLineText';
import React, { useContext, useEffect, useRef, useState } from 'react';
import {Alert, KeyboardAvoidingView, Linking, Platform, StyleSheet, Text, TextInput, View} from "react-native";
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import { KeyboardAwareScrollViewCompat as ScrollView } from '../KeyboardAwareScrollViewCompat';
import { useGoNoteKeyboard } from '@/hooks/useGoNoteKeyboard';
import { stageCentralConsultationDraft } from '@/lib/centralConsultationDraft';
import { configureGoModuleSession, invalidateGoModuleSession, stageGoModuleRequest, type GoModuleActionKind } from '@/lib/goModuleHandoff';
import { readGoLog, subscribeGoLog, getGoLogSnapshot } from '@/lib/goLogStore';
import type { GoEntry } from '../AgendaOperativa';
import { SpaceOrbitWheel } from '../espacios/SpaceOrbitWheel';
import { GoShoppingNote } from '../notes/GoShoppingNote';
import { openShoppingView, runShoppingOperation } from '@/lib/shoppingNoteStore';
import { prepareSolutionShoppingCommand, type SolutionShoppingPreparation } from '@/lib/solutions/goSolutionCommercial';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GoPressable } from '../ui/GoPressable';
import { GoNavigationHand } from '../ui/GoNavigationHand';
import { SpaceFloatingNavigation } from '../espacios/SpaceFloatingNavigation';
import { SpaceChoicePicker } from '../espacios/SpaceChoicePicker';
import { SpaceDateControl } from '../espacios/SpaceDateControl';
import { incidentPresentation } from '../espacios/incidentPresentation';
import { captureAuthIdentity } from '@/lib/authSession';
import { getAdminAccess } from '@/data/adminAccess';
import { onSessionChanged } from '@/lib/sessionEvents';
import { createSolutionRepository } from '@/lib/solutions/solutionRepository';
import { offerTotal, safeCommercialUrl, solutionAiPrompt, solutionId,
  type IncidentSolution, type ProductOffer, type SolutionFile, type SolutionResource, type SolutionScope, type UsualProvider } from '@/lib/solutions/solutionContract';

const repository = createSolutionRepository(AsyncStorage);
type Incident = { id:string;title:string;description:string;status:string;responsibleId?:string|null;plannedFor?:string|null;dueOn?:string|null;
  attachments?:{id:string;name:string;mimeType:string;fileKey:string}[];anchor?:{point?:{x:number;y:number;z:number};surfaceId?:string} };
type Props = { scope: SolutionScope; incident: Incident; onStatus: (status: 'en_proceso' | 'resuelta' | 'reabierta') => Promise<boolean>;
  onClose: () => void; onExit: () => void; onGoAi: () => void; aiIncidentId?:string;
  onExecuteGo?:(token:string)=>void; onGoToPoint?:()=>void; onEditIncident?:()=>void };
type Page = 'solutions' | 'proposal' | 'resource' | 'offer' | 'providers' | 'ai' | 'materials' | 'execute' | 'tracking';
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };
const confirm = (title: string, message: string) => new Promise<boolean>(resolve => Alert.alert(title, message,
  [{ text: 'Cancelar', style: 'cancel', onPress: () => resolve(false) }, { text: 'Confirmar', onPress: () => resolve(true) }],
  { cancelable: true, onDismiss: () => resolve(false) }));
const money = (n: number | null, currency: string) => n === null ? 'Sin comprobar' : `${n.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`;
const numeric = (value: string): number | null => {
  if (!value.trim()) return null;
  if (!/^\d+(?:[.,]\d{1,2})?$/.test(value.trim())) throw Error('Introduce un importe válido con hasta dos decimales.');
  return Number(value.replace(',', '.'));
};

/** Shared solution UI; incident mutation remains in each module's authenticated existing gateway. */
export function IncidentSolutionsPanel({ scope, incident, onStatus, onClose, onExit, onGoAi, aiIncidentId, onExecuteGo, onGoToPoint, onEditIncident }: Props) {
  const insets = useSafeAreaInsets(), hand = useContext(GoNavigationHand);
  const keyboard=useGoNoteKeyboard(true);
  const [shoppingOpen,setShoppingOpen]=useState(false),[shoppingId,setShoppingId]=useState<string|undefined>();
  const shoppingPrepared=useRef<SolutionShoppingPreparation|null>(null);
  const [details,setDetails]=useState(false),[expanded,setExpanded]=useState<string|null>(null);
  const [actionKind,setActionKind]=useState<GoModuleActionKind>('contact'),[observations,setObservations]=useState(''),[includeLocation,setIncludeLocation]=useState(false);
  const [actuation,setActuation]=useState(incident.plannedFor??''),[responsible,setResponsible]=useState(''),[reminders,setReminders]=useState<number[]>([]);
  const [photos,setPhotos]=useState<string[]>([]),[goRows,setGoRows]=useState<GoEntry[]>([]);

  const [file, setFile] = useState<SolutionFile | null>(null), [activeId, setActiveId] = useState('');
  const [page, setPage] = useState<Page>('solutions'), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false), [ready, setReady] = useState(false), [providers, setProviders] = useState<UsualProvider[]>([]);
  const [title, setTitle] = useState(''), [description, setDescription] = useState('');
  const [budget, setBudget] = useState(''), [management, setManagement] = useState(''), [deadline, setDeadline] = useState('');
  const [fromAi, setFromAi] = useState(false), [dateOpen, setDateOpen] = useState(false);
  const [resourceKind, setResourceKind] = useState<SolutionResource['kind']>('material');
  const [resourceName, setResourceName] = useState(''), [requirements, setRequirements] = useState(''), [quantity, setQuantity] = useState('1'), [unit, setUnit] = useState('unidad');
  const [resourceId, setResourceId] = useState(''), [supplier, setSupplier] = useState(''), [product, setProduct] = useState('');
  const [price, setPrice] = useState(''), [shipping, setShipping] = useState(''), [currency, setCurrency] = useState('EUR');
  const [availability, setAvailability] = useState(''), [delivery, setDelivery] = useState(''), [url, setUrl] = useState(''), [source, setSource] = useState('');
  const [observed, setObserved] = useState(today()), [affiliate, setAffiliate] = useState(false);
  const [providerName, setProviderName] = useState(''), [website, setWebsite] = useState(''), [preferences, setPreferences] = useState(''), [providerSearch, setProviderSearch] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const active = file?.proposals.find(p => p.id === activeId) ?? file?.proposals[0];
  const live = useRef(true), lock = useRef(false);
  useEffect(() => {
    let current = true; live.current = true;
    const off = onSessionChanged(() => { live.current = false; setReady(false); setFile(null); setProviders([]); invalidateGoModuleSession(); onClose(); });
    void authorized().then(ok => {
      if (!ok) throw Error('La sesión ha cambiado.');
      return Promise.all([repository.load(scope), repository.providers(scope.userId, scope.organizationId)]);
    }).then(([value, rows]) => {
      if (current) { setFile(value); setActiveId(value.selectedId ?? value.proposals[0]?.id ?? ''); setProviders(rows); setReady(true); }
    }).catch(() => { if (current) setError('No se pudieron abrir las soluciones. Los datos se conservan; cierra y vuelve a entrar.'); });
    return () => { current = false; live.current = false; off(); };
  }, []);
  const authorized = async () => {
    const [identity, access] = await Promise.all([captureAuthIdentity(), getAdminAccess()]);
    return live.current && identity?.userId === scope.userId && access.allowed && access.userId === scope.userId;
  };
  const run = async (operation: () => Promise<void>) => {
    if (lock.current) return; lock.current = true; setBusy(true); setError(''); setNotice('');
    try { if (!await authorized()) throw Error('La sesión ha cambiado.'); await operation(); }
    catch (cause) { if (live.current) setError(cause instanceof Error ? cause.message : 'No se pudo guardar. El borrador se conserva.'); }
    finally { lock.current = false; if (live.current) setBusy(false); }
  };
  const store = async (next: SolutionFile) => {
    const saved = await repository.save(next, file!.revision, authorized);
    if (live.current) setFile(saved); return saved;
  };
  useEffect(()=>{let mounted=true;void readGoLog().then(rows=>{if(mounted)setGoRows(rows);}).catch(()=>{if(mounted)setError('No se pudo consultar el seguimiento de GO.');});
    const off=subscribeGoLog(()=>{if(mounted)setGoRows(getGoLogSnapshot());});return()=>{mounted=false;off();};},[]);
  const actions=goRows.filter(row=>row.ownerUserId===scope.userId && row.moduleOrigin?.userId===scope.userId
    && row.moduleOrigin.source?.spaceId===scope.spaceId && row.moduleOrigin.source?.incidentId===scope.incidentId
    && row.moduleOrigin.source?.versionId===scope.versionId);
  const askAi=()=>run(async()=>{
    const context=[solutionAiPrompt(incident.title,incident.description.slice(0,1800)),
      active?'Propuesta actual: '+active.title+' · '+active.description.slice(0,600):'',
      'Seguimiento: '+actions.slice(0,3).map(row=>(row.moduleOrigin?.evidence==='channel_opened'?'Canal abierto, envío sin confirmar':row.estado)+' · '+(row.dateISO||'Sin fecha')).join('; '),
      'Actuación: '+(actuation||'por concretar')+'; plazo: '+(deadline||incident.dueOn||'por concretar')].filter(Boolean).join('\n');
    stageCentralConsultationDraft(scope.userId,context,aiIncidentId);onGoAi();
  });
  const prepareShopping=()=>run(async()=>{
    const taskScope={userId:scope.userId,context:'live:ADMIN'},isActive=()=>live.current;
    if(!active?.resources.some(r=>r.kind==='material')){setShoppingOpen(true);return;}
    let command=shoppingPrepared.current;
    if(!command){
      const view=await openShoppingView(taskScope,isActive);
      if(!view.entry){setShoppingOpen(true);return;}
      command=prepareSolutionShoppingCommand({source:scope,solutionId:active.id,resources:active.resources,
        destination:{scope:taskScope,organizationId:scope.organizationId,listId:view.entry.id,revision:view.entry.note!.revision},operationId:solutionId(),preparedOn:today()});
      shoppingPrepared.current=command;
    }
    const saved=await runShoppingOperation(taskScope,isActive,command.command,command.listId);
    if(!await authorized())throw Error('La sesión ha cambiado.');
    const link={listId:saved.id,operationId:command.command.operationId,attribution:command.attribution};
    await store({...file!,shoppingLinks:[...(file!.shoppingLinks??[]).filter(row=>row.operationId!==link.operationId),link]});
    setShoppingId(saved.id);setShoppingOpen(true);setNotice('Materiales preparados. Compra sin realizar.');
  });
  const executeGo=(dispatchPurchase=false)=>actionKind==='purchase'&&!dispatchPurchase?prepareShopping():run(async()=>{
    configureGoModuleSession(scope.userId);
    const token=stageGoModuleRequest({userId:scope.userId,origin:{module:'spaces',spaceId:scope.spaceId,incidentId:scope.incidentId,versionId:scope.versionId,...(active?{solutionId:active.id}:{})},
      kind:actionKind,problem:{title:incident.title,description:incident.description},solution:active?{title:active.title,description:active.description}:undefined,
      observations,materials:active?.resources.filter(r=>r.kind==='material'),deadline:deadline||incident.dueOn||null,plannedFor:actuation||null,responsibleName:responsible,reminderMinutes:reminders,
      location:includeLocation?{label:'Punto de la incidencia',surfaceId:incident.anchor?.surfaceId,point:incident.anchor?.point,calibratedMeters:false}:undefined,
      selectedAttachments:(incident.attachments??[]).filter(p=>photos.includes(p.id)),consent:{location:includeLocation,attachments:photos.length>0}});
    if(onExecuteGo)onExecuteGo(token);else{onClose();router.push({pathname:'/',params:{goModuleRequest:token}});}
  });
  const updateProposal = async (next: IncidentSolution) => {
    await store({ ...file!, proposals: file!.proposals.map(p => p.id === next.id ? next : p) });
  };
  const saveProposal = () => run(async () => {
    if (!title.trim()) throw Error('Escribe el nombre de la solución.');
    const previous = file!.proposals.find(p => p.id === editingId);
    const row: IncidentSolution = { id: previous?.id ?? solutionId(), title: title.trim(), description: description.trim(),
      origin: previous?.origin ?? (fromAi ? 'go-ai-reviewed' : 'manual'), resources: previous?.resources ?? [], offers: previous?.offers ?? [],
      selectedOfferIds: previous?.selectedOfferIds ?? [], budget: budget.trim(), management: management.trim(),
      deadline: deadline || null, createdAt: previous?.createdAt ?? new Date().toISOString() };
    await store({ ...file!, selectedId:file!.selectedId??row.id, proposals: previous ? file!.proposals.map(p => p.id === row.id ? row : p) : [...file!.proposals, row] });
    setActiveId(row.id); setPage('solutions'); setNotice('Solución guardada en este dispositivo.');
  });
  const edit = (p?: IncidentSolution) => {
    setEditingId(p?.id ?? null); setTitle(p?.title ?? ''); setDescription(p?.description ?? ''); setBudget(p?.budget ?? '');
    setManagement(p?.management ?? ''); setDeadline(p?.deadline ?? ''); setFromAi(p?.origin === 'go-ai-reviewed'); setDetails(false); setPage('proposal');
  };
  const select = () => run(async () => {
    if (!active) return;
    // Keep the proposal even when the incident update fails. Never claim yellow/green until gateway confirms.
    await store({ ...file!, selectedId: active.id, confirmed: null });
    setNotice('Solución elegida.');
  });
  const resolve = () => run(async () => {
    if (!file?.selectedId) throw Error('Elige primero la solución aplicada.');
    if (!await confirm('Confirmar resolución', '¿Has comprobado personalmente que la incidencia está solucionada?')) return;
    if (!await onStatus('resuelta')) throw Error('No se confirmó la resolución. La incidencia conserva su estado.');
    await store({ ...file, confirmed: { at: new Date().toISOString(), userId: scope.userId, solutionId: file.selectedId } });
    setNotice('Resolución confirmada.');
  });
  const proposalBefore = file?.proposals.find(p => p.id === editingId);
  const providerBefore = providers.find(p => p.id === editingId);
  const resourceBefore = active?.resources.find(r => r.id === resourceId);
  const dirty = page === 'proposal' ? JSON.stringify([title, description, budget, management, deadline, fromAi])
    !== JSON.stringify([proposalBefore?.title ?? '', proposalBefore?.description ?? '', proposalBefore?.budget ?? '',
      proposalBefore?.management ?? '', proposalBefore?.deadline ?? '', proposalBefore?.origin === 'go-ai-reviewed'])
    : page === 'resource' ? !!(resourceName || requirements || quantity !== '1' || unit !== 'unidad')
    : page === 'offer' ? !!(supplier || price || shipping || url || source || availability || delivery || affiliate
      || quantity !== '1' || currency !== 'EUR' || product !== resourceBefore?.name || requirements !== resourceBefore?.requirements)
    : page === 'providers' ? JSON.stringify([providerName, website, preferences]) !== JSON.stringify([
      providerBefore?.name ?? '', providerBefore?.website ?? '', providerBefore?.preferences ?? '']) : false;
  const mayDiscard = () => !dirty ? Promise.resolve(true) : confirm('Salir del borrador', 'Los cambios sin guardar de este formulario no se conservarán.');
  const back = async () => {
    if (busy) return;
    if (keyboard.isActive()) { if(!await keyboard.dismiss())setError('Pulsa Listo para ocultar el teclado.');return; }
    if (!await mayDiscard()) return;
    if (page === 'solutions') onClose(); else setPage('solutions');
  };
  const action = (label: string, onPress: () => void | Promise<unknown>, testID?: string) => <GoPressable testID={testID}
    accessibilityRole="button" disabled={!ready || busy} onPress={onPress} style={styles.button}><Text style={styles.buttonText}>{label}</Text></GoPressable>;
  const input = (label: string, value: string, change: (s: string) => void, multiline = false) => <View style={{ gap: 4 }}>
    <Text style={styles.label}>{label}</Text><TextInput accessibilityLabel={label} value={value} onChangeText={change} editable={!busy}
      multiline={multiline} maxLength={multiline ? 6000 : 500} placeholderTextColor="#607b91" style={[styles.input, multiline && { minHeight: 86, textAlignVertical: 'top' }]} /></View>;
  const state = incidentPresentation(incident.status);
  const cardStyle=page==='materials'?[styles.card,styles.resourceCard]:styles.card;
  return <Modal closeGestureEnabled={!busy} visible animationType="slide" onRequestClose={() => { void back(); }}>
    {shoppingOpen&&<GoShoppingNote visible scope={{userId:scope.userId,context:'live:ADMIN'}} ready={ready} handedness={hand}
      initialListId={shoppingId} onClose={()=>setShoppingOpen(false)}/>}
    <KeyboardAvoidingView style={[styles.screen, { paddingTop: insets.top + 12, paddingBottom: insets.bottom }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={styles.header}><SpaceSolutionsHeading />
        <Text style={styles.subtitle}>{incident.title}</Text><Text style={{ color: state.color, fontWeight: '700' }}>{state.label}</Text></View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, justifyContent: page==='materials'||page==='resource'?'flex-start':'flex-end', padding: 16, gap: page==='materials'||page==='resource'?8:12, paddingBottom: page==='materials'||page==='resource'?12:16 }}>
        {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
        {!!notice && <Text accessibilityLiveRegion="polite" style={styles.note}>{notice}</Text>}
        {!ready && !error && <Text accessibilityLiveRegion="polite" style={styles.note}>Abriendo soluciones…</Text>}
        {page === 'solutions' && <>
          {file?.proposals.map(p=><View key={p.id} style={[styles.card,file.selectedId===p.id&&{borderColor:'#1685d1'}]}>
            <GoPressable testID={'solution-card-'+p.id} onPress={()=>{setActiveId(p.id);setExpanded(expanded===p.id?null:p.id);}} style={{minHeight:46,justifyContent:'center'}}>
              <Text style={styles.subtitle}>{p.title}{file.selectedId===p.id?' · Elegida':''}</Text>
              <Text style={styles.note}>{p.origin==='demonstration'?'Ejemplo':p.origin==='go-ai-reviewed'?'GO IA · revisada':'Propuesta'}{p.deadline?' · '+p.deadline.split('-').reverse().join('/'):''}</Text>
            </GoPressable>
            {expanded===p.id&&<><Text style={styles.text}>{p.description}</Text><View style={styles.row}>
              {action('Elegir',select,'solution-select')}{action('Editar',()=>edit(p))}{action('Ejecutar GO',()=>setPage('execute'),'solution-execute')}
            </View></>}
          </View>)}
          <View style={{marginHorizontal:-16}}><SpaceOrbitWheel variant="context" testPrefix="solution-orbit" busy={!ready||busy}
            actions={[{id:'manual',label:'Proponer',icon:'edit-3'},{id:'execute',label:'Ejecutar GO',icon:'send'},{id:'materials',label:'Materiales',icon:'shopping-bag'},{id:'tracking',label:'Seguimiento',icon:'activity'}]}
            onAction={id=>{if(id==='manual')edit();else if(id==='execute')setPage('execute');else if(id==='materials')setPage('materials');else setPage('tracking');}}
            onGoAi={()=>{void askAi();}} /></View>
          <View style={[styles.dock,hand==='left'?{paddingLeft:80}:{paddingRight:80}]}>
            {file?.selectedId&&incident.status!=='resuelta'&&action('Confirmar resolución',resolve,'solution-resolve')}
            {incident.status==='resuelta'&&action('Reabrir incidencia',()=>run(async()=>{if(!await confirm('Reabrir incidencia','¿Necesita nuevas actuaciones?'))return;if(!await onStatus('reabierta'))throw Error('No se confirmó la reapertura.');setNotice('Incidencia reabierta.');}),'solution-reopen')}
            <View style={styles.row}>{onGoToPoint&&action('Ir al punto',onGoToPoint)}{onEditIncident&&action('Editar incidencia',onEditIncident)}</View>
          </View>
        </>}
        {page==='materials'&&<>
                    {active && <View style={cardStyle}>
            <Text style={styles.subtitle}>Recursos · {active.title}</Text>
            {active.resources.map(r => <View key={r.id} style={cardStyle}>
              <Text style={styles.label}>{({ material: 'Material', tool: 'Herramienta', professional: 'Profesional' })[r.kind]} · {r.name}</Text>
              <Text style={styles.text}>{r.quantity} {r.unit} · {r.requirements}</Text>
              {r.kind === 'material' && action('Comparar proveedores', () => { setResourceId(r.id); setProduct(r.name); setRequirements(r.requirements); setQuantity('1'); setSupplier(''); setPrice(''); setShipping(''); setUrl(''); setSource(''); setAvailability(''); setDelivery(''); setAffiliate(false); setPage('offer'); })}
              {active.offers.filter(o => o.resourceId === r.id).map(o => {
                const total = offerTotal(o), chosen = active.selectedOfferIds.includes(o.id);
                return <View key={o.id} style={cardStyle}>
                  <Text style={styles.subtitle}>{o.product} · {o.supplier}</Text>
                  <Text style={styles.text}>{o.characteristics} · Cantidad {o.quantity}</Text>
                  <Text style={styles.text}>Unidad {money(o.unitPrice, o.currency)} · Productos {money(total.subtotal, o.currency)}</Text>
                  <Text style={styles.text}>Envío {money(o.shipping, o.currency)} · Total {money(total.total, o.currency)}</Text>
                  <Text style={styles.text}>Disponibilidad: {o.availability ?? 'Sin comprobar'} · Entrega: {o.delivery ?? 'Sin comprobar'}</Text>
                  <Text style={styles.note}>{o.evidence === 'demonstration' ? 'Demostración · sin oferta real' : 'Observación aportada por el usuario · no verificada en tiempo real'} · {new Date(o.observedAt).toLocaleDateString('es-ES')} · Fuente: {o.source}</Text>
                  {o.affiliate && <Text style={styles.label}>Enlace comercial remunerado</Text>}
                  <View style={styles.row}>{o.url && action('Ver producto', () => run(async () => { await Linking.openURL(safeCommercialUrl(o.url!)); }))}
                    {action(chosen ? 'Retirar selección' : 'Incorporar a solución', () => run(async () => { await updateProposal({ ...active, selectedOfferIds: chosen
                      ? active.selectedOfferIds.filter(id => id !== o.id) : [...active.selectedOfferIds, o.id] }); }))}</View>
                </View>;
              })}
            </View>)}
            {!!active.budget && <Text style={styles.text}>Presupuesto: {active.budget}</Text>}
            {!!active.management && <Text style={styles.text}>Gestiones: {active.management}</Text>}
            {!!active.deadline && <Text style={styles.text}>Plazo: {active.deadline.split('-').reverse().join('/')}</Text>}
          </View>}

          {!active&&<Text style={styles.note}>Añade o elige una solución.</Text>}
        </>}
        {page==='execute'&&<>
          {active&&<Text style={styles.subtitle}>{active.title}</Text>}
          <SpaceChoicePicker label="Acción" value={actionKind} onChange={v=>setActionKind(v as GoModuleActionKind)} options={[
            {value:'contact',label:'Enviar un GO'},{value:'professional',label:'Solicitar profesional'},{value:'call',label:'Llamar'},
            {value:'quote',label:'Pedir presupuesto'},{value:'purchase',label:'Materiales · GO Compras'},{value:'service',label:'Solicitar servicio'},{value:'schedule',label:'Programar actuación'}]} />
          <Text style={styles.note}>Destinatario y responsable: selección en GO.</Text>
          {<SpaceDateControl label="Actuación" value={actuation} onChange={setActuation} open={dateOpen} onToggle={()=>setDateOpen(v=>!v)} onClose={()=>setDateOpen(false)} optional/>}
          {action('Más opciones',()=>setDetails(v=>!v))}
          {details&&<>{input('Observaciones (opcional)',observations,setObservations,true)}
            <SpaceChoicePicker label="Responsable" value={responsible} onChange={setResponsible} options={[{value:'',label:'Por concretar'},{value:'Mi cuenta',label:'Mi cuenta'}]}/>
            <Text style={styles.label}>Recordar antes</Text><View style={styles.row}>{[15,60,1440].map(n=><View key={n}>{action((reminders.includes(n)?'✓ ':'')+(n===1440?'1 día':n===60?'1 hora':'15 min'),()=>setReminders(rows=>rows.includes(n)?rows.filter(i=>i!==n):[...rows,n]))}</View>)}</View>
            {action(includeLocation?'Ubicación incluida':'Incluir ubicación del punto',()=>setIncludeLocation(v=>!v))}
            {(incident.attachments??[]).filter(a=>a.mimeType.startsWith('image/')).map(a=><View key={a.id}>{action((photos.includes(a.id)?'✓ ':'')+a.name,()=>setPhotos(rows=>rows.includes(a.id)?rows.filter(id=>id!==a.id):[...rows,a.id]))}</View>)}
          </>}
          {!!photos.length&&<Text style={styles.note}>Revisa el envío de fotografías en el canal elegido; todavía no se han enviado.</Text>}
          <View style={[styles.dock,hand==='left'?{paddingLeft:80}:{paddingRight:80}]}>{action(actionKind==='purchase'?'Abrir GO Compras':'Continuar en GO',()=>executeGo(),'solution-go-open')}{actionKind==='purchase'&&action('Solicitar compra con GO',()=>executeGo(true),'solution-purchase-request')}</View>
        </>}
        {page==='tracking'&&<>
          {actions.map(row=><View key={row.id} style={cardStyle}>
            <Text style={styles.subtitle}>{row.intentLabel||'GO'} · {row.contactName||'Mi cuenta'}</Text>
            <Text style={styles.text}>{row.assignedTo||'Responsable por concretar'} · {row.dateISO?row.dateISO.split('-').reverse().join('/'):'Fecha por concretar'}</Text>
            <Text style={styles.note}>{row.deleted?'Retirado':row.estado==='rechazado'?'Cancelado':row.moduleOrigin?.evidence==='channel_opened'?'Canal abierto · envío sin confirmar':row.moduleOrigin?.evidence==='scheduled'?'Programado en GO':'Guardado en GO'} · {row.estado}</Text>
            {!!row.dateISO&&row.dateISO<today()&&row.estado==='pendiente'&&<Text style={styles.error}>Fecha prevista vencida</Text>}
          </View>)}
          {!actions.length&&<Text style={styles.note}>Aún no hay acciones registradas.</Text>}
          {action('Seguimiento con GO',()=>setPage('execute'))}
        </>}
        {page === 'proposal' && <>
          {input('Nombre de la solución', title, setTitle)}{input('Propuesta', description, setDescription, true)}
          {action('Más detalles',()=>setDetails(v=>!v))}{details&&<>{input('Presupuesto y fuente (opcional)', budget, setBudget, true)}{input('Gestiones realizadas o pendientes', management, setManagement, true)}
          <SpaceDateControl label="Plazo de la solución" value={deadline} onChange={setDeadline} optional open={dateOpen}
            onToggle={() => setDateOpen(v => !v)} onClose={() => setDateOpen(false)} />
          {!editingId && action(fromAi ? 'Origen: GO IA revisada' : 'Origen: manual', () => setFromAi(v => !v))}</>}
          <View style={styles.dock}>{action('Guardar solución', saveProposal, 'solution-save')}</View>
        </>}
        {page === 'resource' && active && <>
          <SpaceChoicePicker label="Tipo de recurso" value={resourceKind} onChange={v => setResourceKind(v as SolutionResource['kind'])}
            options={[{ value: 'material', label: 'Material' }, { value: 'tool', label: 'Herramienta' }, { value: 'professional', label: 'Profesional' }]} />
          {input('Nombre del recurso', resourceName, setResourceName)}{input('Características necesarias', requirements, setRequirements, true)}
          <View style={styles.row}><View style={{ flex: 1 }}>{input('Cantidad', quantity, setQuantity)}</View><View style={{ flex: 1 }}>{input('Unidad', unit, setUnit)}</View></View>

        </>}
        {page === 'offer' && active && <>
          <Text style={styles.subtitle}>Comparar · {active.resources.find(r => r.id === resourceId)?.name}</Text>
          <Text style={styles.note}>Añade datos comprobados y su fuente. La búsqueda comercial automática está pendiente de autorización.</Text>
          <SpaceChoicePicker label="Proveedor habitual" searchable value={supplier} onChange={setSupplier}
            options={[{ value: '', label: 'Otro proveedor' }, ...providers.map(p => ({ value: p.name, label: p.name }))]} />
          {input('Proveedor', supplier, setSupplier)}{input('Producto', product, setProduct)}{input('Características', requirements, setRequirements, true)}
          <View style={styles.row}><View style={{ flex: 1 }}>{input('Cantidad de presentaciones', quantity, setQuantity)}</View><View style={{ flex: 1 }}>{input('Moneda', currency, setCurrency)}</View></View>
          <View style={styles.row}><View style={{ flex: 1 }}>{input('Precio unitario (vacío si desconocido)', price, setPrice)}</View><View style={{ flex: 1 }}>{input('Envío (vacío si desconocido)', shipping, setShipping)}</View></View>
          {input('Disponibilidad comprobada', availability, setAvailability)}{input('Plazo de entrega comprobado', delivery, setDelivery)}
          {input('Enlace directo al producto (opcional)', url, setUrl)}{input('Fuente de la información', source, setSource)}
          <SpaceDateControl label="Fecha de la información" value={observed} onChange={setObserved} open={dateOpen} onToggle={() => setDateOpen(v => !v)} onClose={() => setDateOpen(false)} />
          {action(affiliate ? 'Enlace remunerado: sí' : 'Enlace remunerado: no', () => setAffiliate(v => !v))}
          {action('Guardar para comparar', () => run(async () => {
            const offer: ProductOffer = { id: solutionId(), resourceId, product: product.trim(), characteristics: requirements.trim(), supplier: supplier.trim(),
              quantity: Number(quantity), unitPrice: numeric(price), currency: currency.toUpperCase().trim(), shipping: numeric(shipping),
              availability: availability.trim() || null, delivery: delivery.trim() || null, url: url.trim() ? safeCommercialUrl(url.trim()) : null,
              source: source.trim(), observedAt: observed + 'T12:00:00Z', affiliate, evidence: 'manual' };
            await updateProposal({ ...active, offers: [...active.offers, offer] }); setPage('solutions');
          }), 'solution-offer-save')}
        </>}
        {page === 'providers' && <>
          <Text style={styles.subtitle}>Mis proveedores habituales</Text>
          {input('Buscar proveedor', providerSearch, setProviderSearch)}
          {providers.filter(p => p.name.toLocaleLowerCase('es').includes(providerSearch.toLocaleLowerCase('es'))).map(p => <View key={p.id} style={cardStyle}>
            <Text style={styles.label}>{p.name}</Text><Text style={styles.text}>{p.website}</Text><Text style={styles.note}>{p.preferences}</Text>
            {p.website && action('Abrir web del proveedor', () => run(async () => { await Linking.openURL(safeCommercialUrl(p.website!)); }))}
            {action('Editar proveedor', () => { setEditingId(p.id); setProviderName(p.name); setWebsite(p.website ?? ''); setPreferences(p.preferences); })}
          </View>)}
          {input('Nombre del proveedor o establecimiento', providerName, setProviderName)}{input('Página web (opcional)', website, setWebsite)}{input('Preferencias de compra', preferences, setPreferences, true)}
          {action('Guardar proveedor', () => run(async () => {
            const rows = await repository.saveProvider(scope.userId, scope.organizationId, { id: editingId ?? solutionId(), name: providerName.trim(), website: website.trim() || undefined, preferences: preferences.trim() }, authorized);
            setProviders(rows); setEditingId(null); setProviderName(''); setWebsite(''); setPreferences(''); setNotice('Proveedor guardado en este dispositivo.');
          }), 'solution-provider-save')}
        </>}
      </ScrollView>
      {page==='resource'&&active&&<View testID="solution-resource-save" style={[styles.resourceActions,hand==='left'?{paddingLeft:96,paddingRight:16}:{paddingLeft:16,paddingRight:96}]}>
        {action('Guardar recurso', () => run(async () => {
            const n = Number(quantity.replace(',', '.')); if (!resourceName.trim() || !Number.isFinite(n) || n <= 0) throw Error('Revisa el recurso y la cantidad.');
            await updateProposal({ ...active, resources: [...active.resources, { id: solutionId(), kind: resourceKind, name: resourceName.trim(), requirements: requirements.trim(), quantity: n, unit: unit.trim() }] }); setPage('solutions');
          }))}
      </View>}
      {page==='materials'&&<View testID="solution-resources-actions" style={[styles.resourceActions,hand==='left'?{paddingLeft:96,paddingRight:16}:{paddingLeft:16,paddingRight:96}]}>
          {active&&action('Preparar en GO Compras',()=>{setActionKind('purchase');setPage('execute');},'solution-shopping')}
          {action('Mis proveedores',()=>{setEditingId(null);setPage('providers');})}
          {active&&action('Añadir recurso',()=>{setResourceName('');setRequirements('');setQuantity('1');setUnit('unidad');setPage('resource');},'solution-resource-new')}
      </View>}
      {keyboard.visible&&<GoPressable testID="solution-keyboard-done" busy={keyboard.dismissing} onPress={async()=>{if(!await keyboard.dismiss())setError('No se pudo ocultar el teclado. Puedes reintentar.');}} style={[styles.button,{marginHorizontal:16,marginBottom:8},(page==='materials'||page==='resource')&&(hand==='left'?{marginLeft:96}:{marginRight:96})]}><Text style={styles.buttonText}>Listo · ocultar teclado</Text></GoPressable>}
      <SpaceFloatingNavigation keyboardDismiss={false} screenKey="solutions" disabled={busy} onBack={() => { void back(); }} onExit={() => { if (keyboard.isActive()) {void keyboard.dismiss();return;} if (!busy) void mayDiscard().then(ok => { if (ok) onExit(); }); }} />
    </KeyboardAvoidingView>
  </Modal>;
}
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#fff' }, header: { paddingHorizontal: 16, gap: 5 },
  title: { color: '#17365f', fontSize: 24, fontWeight: '800' }, subtitle: { color: '#17365f', fontSize: 18, fontWeight: '800' },
  text: { color: '#213b54', fontSize: 15 }, note: { color: '#4d677c', fontSize: 13 }, label: { color: '#17365f', fontWeight: '700', fontSize: 14 },
  error: { color: '#b32638', fontSize: 15 }, card: { padding: 12, gap: 9, backgroundColor: '#f5faff', borderRadius: 12, borderWidth: 1, borderColor: '#d3e2ef' },
  input: { borderWidth: 1, borderColor: '#c4d6e5', borderRadius: 10, padding: 10, minHeight: 48, color: '#17365f', backgroundColor: '#fff', fontSize: 15 },
  resourceCard: { padding:10,gap:6 },
  resourceActions: { gap:8,paddingTop:4,paddingBottom:8,backgroundColor:'#fff' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, dock: { gap: 8 },
  button: { minHeight: 46, paddingVertical: 11, paddingHorizontal: 13, backgroundColor: '#e5f1fc', borderColor: '#b3d2ee', borderWidth: 1, borderRadius: 11, justifyContent: 'center', alignItems: 'center' },
  buttonText: { color: '#17365f', fontSize: 15, fontWeight: '700', textAlign: 'center' },
});
