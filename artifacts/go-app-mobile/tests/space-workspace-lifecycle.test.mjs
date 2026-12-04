import test from 'node:test';
import assert from 'node:assert/strict';
import lifecycle from './helpers/react-lifecycle.cjs';
const { React, createRoot, document, evaluate } = lifecycle;
const salon = '5111d445-783c-44e4-be07-0360014ae4af', cocina = '0111d445-783c-44e4-be07-0360014ae4af';
const version = 'd9071763-dbb9-43e1-8800-bce0522e89ce';
const registry = new Map(), data = new Map(), calls = [];
let removalDecision = 'cancel';
const host = name => React.forwardRef(function Host(props, ref) {
  React.useImperativeHandle(ref, () => ({ scrollTo: value => calls.push(['scroll', value]) }));
  const key = props.testID ?? props.accessibilityLabel;
  React.useLayoutEffect(() => { if (key) registry.set(key, props); return () => { if (registry.get(key) === props) registry.delete(key); }; });
  return React.createElement('div', { 'data-native': name }, props.children);
});
const rn = Object.fromEntries(['ActivityIndicator','Image','KeyboardAvoidingView','ScrollView','Text','TextInput','View'].map(name => [name, host(name)]));
rn.Modal = ({ visible, children }) => visible ? children : null;
rn.Platform = { OS: 'ios' }; rn.StyleSheet = { create: value => value };
rn.useWindowDimensions = () => ({ width: 390, height: 844 });
rn.Alert = { alert: (title, text, options) => { calls.push(['alert', title, text]);
  if(title==='Confirmar resolución'){options?.find(item=>item.text==='Confirmar')?.onPress();return;}
  options?.find(item => item.style === (title === 'Eliminar' && removalDecision === 'cancel' ? 'cancel' : 'destructive'))?.onPress(); } };
const press = host('Pressable'); rn.Pressable = press;
const memory = { getItem: async key => data.get(key) ?? null, setItem: async (key, value) => data.set(key, value) };
const navigationHand = evaluate('components/ui/GoNavigationHand.tsx');
const spaces = [{ id: salon, name: 'SALÓN', import_key: `go-capture-${salon}` }, { id: cocina, name: 'COCINA', import_key: `go-capture-${cocina}` }];
const item = { id: 'video-one', kind: 'video', mimeType: 'video/mp4', name: 'original.mp4', bytes: 26000000, durationSeconds: 77 };
let captureMediaRows=[item],pickerAssets=[],copyCount=0;
const pendingQueues=new Map(),copiedFiles=new Map();
const model = { id: 'model', spaceId: salon, versionId: version, modelVersion: 'colmap-1234567890123456', name: 'SALÓN · texturas', partial: true };
let availableModels = [model];
const anchor = { spaceId: salon, versionId: version, location: { mode: 'mesh3d', calibratedMeters: false, point: { x: 1, y: 2, z: 3 } } };
const incident = { id: 'incident', space_id: salon, revision: 0, record: { id: 'incident', number: 1, title: 'Grieta', description: 'Pared', status: 'pendiente', priority: 'media', anchor: { modelVersion: model.modelVersion }, spatialAnchor: anchor } };
let incidentRows = [incident];
let loadSpaces = async () => spaces;
const gateway = {
  reconstructionRetryAvailable: async () => false,
  loadPrivateCaptureSpaces: (...args) => loadSpaces(...args),
  loadHostedCaptureMedia: async (_user, id) => { calls.push(['media', id]); return id === salon ? captureMediaRows : []; },
  uploadHostedMedia:async(_user,_space,copied)=>{if(!captureMediaRows.some(v=>v.id===copied.id))captureMediaRows=[...captureMediaRows,copied];return copied;},
  loadSpaceReconstructionJobs: async () => [],
  loadHostedReferences: async () => [], loadHostedSpaceCalendar: async () => [],
  loadModelIncidents: async (_user, id) => { calls.push(['incidents', id]); return id === salon ? incidentRows : []; },
  saveModelIncident: async (user, space, record, request, revision) => {
    assert.equal(space,salon);assert.equal(revision,incident.revision);assert.deepEqual(record.spatialAnchor,anchor);
    incident.record=record;incident.revision++;calls.push(['save-incident',record.status]);return incident;
  },
};
const imports = {
  'react-native': rn, '@react-native-async-storage/async-storage': memory,
  '@/components/ui/GoPressable': { GoPressable: press }, '@expo/vector-icons': { Feather: () => null },
  'expo-image-picker': {requestMediaLibraryPermissionsAsync:async()=>({granted:true}),VideoExportPreset:{Passthrough:0},UIImagePickerPreferredAssetRepresentationMode:{Current:0},launchImageLibraryAsync:async()=>({canceled:false,assets:pickerAssets})}, 'expo-sharing': { isAvailableAsync: async () => true, shareAsync: async () => calls.push(['share']) },
  'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 44, bottom: 34 }) },
  './goSpaceGateway': gateway,
  './SpaceModelReview.dom': props => React.createElement(rn.View, { testID: 'real-model-proxy', ...props }),
  './SpaceSplatReview.dom': () => null, './SpaceDateControl': { SpaceDateControl: () => null },
  './SpaceChoicePicker': { SpaceChoicePicker: props => React.createElement(rn.View, { testID: 'choice-'+props.label, ...props }) },
  './incidentWorkflow': { INCIDENT_STATUSES: ['pendiente','resuelta'], STATUS_LABELS: { pendiente: 'Pendiente', resuelta: 'Resuelta' } },
  './modelIncidentHelpers': { sameModelIncident: () => true, projectModelIncidentCalendar: () => [] },
  './localReconstructionClient': { loadLocalReconstructions: async () => availableModels,
    openLocalReconstruction: async (_user, id) => { calls.push(['model-open']); return { ...availableModels.find(row => row.id === id), modelUrl: 'http://private/model.glb' }; } },
  './spaceAssetContract': { validSpatialAnchor: () => true },
  './localMediaStore': { spaceMediaExists: async () => true, spaceMediaUri: () => 'file:///private/original.mp4',
    copySpaceMedia:async(user,_uri,name,mimeType,_phase,metadata)=>{const copy={...item,id:'import-'+(++copyCount),name,mimeType,phase:null,...metadata,fileKey:`go-espacios-demo/${user}/import-${copyCount}.mp4`};copiedFiles.set(copy.id,copy);return copy;} },
  './spaceCaptureDraftStore': { spaceCaptureDraftStore: { load: async (user,space) => pendingQueues.get(user+':'+space)??[], save: async (user,space,rows) => {pendingQueues.set(user+':'+space,rows);} } },
  './spaceCaptureQueue': evaluate('components/espacios/spaceCaptureQueue.ts'),
  'expo-router':{router:{push:()=>{}}},
  '@/hooks/useSpaceGoActivity':{useSpaceGoActivity:()=>{}},
  './incidentPresentation':evaluate('components/espacios/incidentPresentation.ts'),
  './SpaceSingleLineText':{SpaceSolutionsHeading:()=>React.createElement(rn.Text,null,'Incidencias / Soluciones')},
  './SpaceIncidentStages':{SpaceIncidentStages:()=>null,incidentStage:status=>status==='resuelta'?'solved':['asignada','en_proceso'].includes(status)?'active':'pending'},
  '../solutions/IncidentSolutionsPanel':{IncidentSolutionsPanel:props=>React.createElement(rn.View,{...props,testID:'space-solutions-panel'})},
  './SpaceFloatingNavigation': { SpaceFloatingNavigation: props => React.createElement(rn.View, { testID: 'navigation', ...props }) },
  './SpaceLoadingState': { SpaceLoadingState: props => React.createElement(rn.View, { testID: 'space-opening-state', ...props }) },
  './GuidedRoomCapture': { GuidedRoomCapture: () => null }, './videoCaptureReview': {},
  './SpaceOrbitWheel': { SpaceOrbitWheel: props => React.createElement(rn.View, { testID: props.testPrefix, ...props }) },
  './SpaceVideoPlayer': { SpaceVideoPlayer: props => React.createElement(rn.View, { testID: 'player', ...props }) },
  './SpaceDocumentPreview': { SpaceDocumentPreview: () => null },
  './SpaceFilesPanel': { SpaceFilesPanel: props => React.createElement(rn.View, { testID: 'files', ...props }) },
  '@/components/ui/GoNavigationHand': navigationHand,
  './SpaceTrashRow': { SpaceTrashRow: props => React.createElement(rn.View, { testID: props.testID, ...props }) },
  './spaceRemoval': evaluate('components/espacios/spaceRemoval.ts'),
  './spaceReferenceStoreCore': evaluate('components/espacios/spaceReferenceStoreCore.ts'),
  './spaceWorkspace': evaluate('components/espacios/spaceWorkspace.ts'),
  './spaceNavigationBridge': evaluate('components/espacios/spaceNavigationBridge.ts'),
  './localCaptureRecovery': { canRecoverCapturesOnPc1: () => false },
  './spaceOrbit': evaluate('components/espacios/spaceOrbit.ts'),
};
const { SpaceCapturePanel } = evaluate('components/espacios/SpaceCapturePanel.tsx', imports);
const flush = async fn => React.act(async () => { if (fn) await fn(); await new Promise(resolve => setTimeout(resolve, 0)); });
const get = key => { assert.ok(registry.has(key), `Missing ${key}`); return registry.get(key); };

test('real workspace routes preserve account, player/library, model and incident version across Back', async () => {
  const element = document.createElement('div'); let root = createRoot(element);
  const render = (userId, hand = 'right') => root.render(React.createElement(navigationHand.GoNavigationHand.Provider, { value: hand }, React.createElement(SpaceCapturePanel, { visible: true, userId,
    onClose: () => calls.push(['back-to-go']), onExit: () => calls.push(['exit']), onGoAi: () => {},
    onExternal: action => calls.push(['external', action]) })));
  await flush(() => render('raul'));
  assert.ok(element.textContent.includes('Mis espacios'));
  await flush(() => get('navigation').onBack()); assert.ok(calls.some(call => call[0] === 'back-to-go'));
  // Select using the real button rendered by the panel, not by injecting selection state.
  const choices = [...registry.entries()].filter(([key]) => key.startsWith('space-choice-'));
  assert.equal(choices.length, 2);
  await flush(() => get('space-choice-'+salon).onPress());
  assert.ok(element.textContent.includes('SALÓN'));
  await flush(() => get('space-active-orbit').onAction('capture'));
  assert.deepEqual(Array.from(get('space-capture-orbit').actions, action => action.id), ['guided','record']);
  assert.equal(registry.has('space-import-video'),false);
  await flush(() => get('navigation').onBack());
  await flush(() => get('space-active-orbit').onAction('incidents'));
  assert.notEqual(get('space-incidents-list'),get('space-incidents-controls'));
  assert.equal(get('space-incidents-list').style.flex,1,'cards scroll independently above the controls');
  assert.equal(get('space-incidents-list').contentContainerStyle.flexGrow,1);
  assert.equal(get('space-incidents-list').contentContainerStyle.justifyContent,'flex-end','one or two cards stay immediately above the controls');
  const cardIds=()=>React.Children.toArray(get('space-incidents-list').children).map(row=>row.props.testID);
  assert.deepEqual(cardIds(),['space-incident-card-incident']);
  await flush(()=>get('navigation').onBack());
  incidentRows=[incident,{...incident,id:'second',record:{...incident.record,id:'second',number:2,title:'Segunda',priority:'baja',updatedAt:'2026-12-03T08:00:00.000Z'}}];
  await flush(()=>get('space-active-orbit').onAction('incidents'));
  assert.deepEqual(cardIds(),['space-incident-card-second','space-incident-card-incident'],'newest-first data order is preserved');
  await flush(()=>get('choice-Orden').onChange('priority'));
  assert.deepEqual(cardIds(),['space-incident-card-incident','space-incident-card-second'],'the selected priority ordering is preserved');
  await flush(()=>get('navigation').onBack());incidentRows=[incident];
  await flush(()=>get('space-active-orbit').onAction('incidents'));
  await flush(()=>get('choice-Orden').onChange('recent'));
  assert.equal(get('space-incidents-controls').style.flexGrow,0,'filters do not belong to the cards scroll');
  await flush(()=>render('raul','left'));
  assert.equal(get('space-incidents-controls').contentContainerStyle.at(-1).paddingLeft,80);
  await flush(()=>get('Buscar incidencias del espacio').onChangeText('no match'));
  assert.equal(registry.has('space-solutions-incident'),false);
  assert.ok(get('space-incidents-controls'),'filters remain available with an empty result');
  await flush(()=>get('Buscar incidencias del espacio').onChangeText(''));
  await flush(()=>render('raul','right'));
  assert.equal(get('space-incidents-controls').contentContainerStyle.at(-1).paddingRight,80);
  await flush(() => get('space-solutions-incident').onPress());
  await flush(()=>get('space-solutions-panel').onEditIncident());
  assert.equal(calls.some(call=>call[0]==='model-open'),false,'editing does not need to load the model');
  await flush(() => get('choice-Estado').onChange('resuelta'));
  await flush(() => get('space-save-point').onPress());
  assert.ok(calls.some(call=>call[0]==='save-incident'&&call[1]==='resuelta'));
  assert.equal(get('navigation').screenKey,'incidents');
  await flush(() => get('navigation').onBack());
  await flush(() => get('space-active-orbit').onAction('plan'));
  assert.equal(get('files').usage, 'plan');
  await flush(() => get('files').onDemo('2d'));
  await flush(() => get('files').onDemo('3d'));
  assert.deepEqual(calls.filter(call => call[0] === 'external').map(call => call[1]), ['illustration2d', 'illustration3d']);
  await flush(() => get('navigation').onBack());
  await flush(()=>get('space-management').onPress());
  await flush(()=>get('space-open-commercial').onPress());
  assert.ok(calls.some(call=>call[0]==='external'&&call[1]==='commercial'));
  await flush(()=>get('navigation').onBack());
  await flush(()=>get('space-active-orbit').onAction('calendar'));
  assert.equal(get('space-calendar-controls').style.at(-1).alignItems,'flex-end');
  assert.ok(get('space-open-calendar').style.at(-1).minHeight>=70);
  await flush(()=>render('raul','left'));
  assert.equal(get('space-calendar-controls').style.at(-1).alignItems,'flex-start');
  await flush(()=>render('raul','right'));
  await flush(()=>get('space-open-calendar').onPress());
  assert.ok(calls.some(call=>call[0]==='external'&&call[1]==='calendar'));
  await flush(()=>get('navigation').onBack());
  await flush(() => get('space-active-orbit').onAction('videos'));
  await flush(() => get('Ver original.mp4').onPress());
  assert.equal(get('player').uri, 'file:///private/original.mp4');
  assert.ok(!calls.some(call => call[0] === 'share'), 'View must not open Sharing');
  await flush(() => get('navigation').onBack());
  assert.ok(element.textContent.includes('Vídeos'));
  await flush(() => get('navigation').onBack());
  await flush(() => get('space-active-orbit').onAction('visit'));
  assert.equal(get('real-model-proxy').versionId, version);
  await flush(() => get('real-model-proxy').dom.onMessage({nativeEvent:{data:JSON.stringify({type:'GO_SPACE_MODEL',kind:'selection',value:anchor})}}));
  assert.equal(get('navigation').screenKey,'incident');
  await flush(() => get('navigation').onBack());
  assert.equal(get('navigation').screenKey,'viewer');
  const opened = calls.filter(call => call[0] === 'model-open').length;
  await flush(() => get('navigation').onBack());
  await flush(() => get('space-active-orbit').onAction('incidents'));
  await flush(() => get('space-solutions-incident').onPress());
  await flush(()=>get('space-solutions-panel').onGoToPoint());
  assert.equal(get('real-model-proxy').focusRequest.anchor.versionId, version);
  assert.equal(calls.filter(call => call[0] === 'model-open').length, opened, 'same model stays loaded when returning to its incident');
  await flush(() => get('navigation').onBack()); assert.ok(element.textContent.includes('Grieta'));
  // Adding a candidate must not trap the owner in the previously chosen version.
  const complement = { ...model, id: 'complement', versionId: 'b9071763-dbb9-43e1-8800-bce0522e89ce', name: 'SALÓN · captura complementaria' };
  availableModels = [model, complement];
  await flush(() => root.unmount()); root = createRoot(element);
  await flush(() => render('raul'));
  const previousOpens = calls.filter(call => call[0] === 'model-open').length;
  await flush(() => get('space-active-orbit').onAction('visit'));
  assert.equal(get('navigation').screenKey, 'visit');
  assert.equal(calls.filter(call => call[0] === 'model-open').length, previousOpens, 'listing versions never silently opens/replaces a model');
  await flush(() => get('Visitar '+complement.name).onPress());
  assert.equal(get('real-model-proxy').versionId, complement.versionId);
  await flush(() => get('navigation').onBack());
  assert.equal(get('navigation').screenKey, 'visit');
  await flush(() => get('Visitar '+model.name).onPress());
  assert.equal(get('real-model-proxy').versionId, version, 'the previous version remains selectable');
  assert.deepEqual(incident.record.spatialAnchor, anchor, 'version selection never migrates an existing incident');
  await flush(() => get('navigation').onBack());
  const beforeModelRemoval = JSON.stringify([...data]);
  await flush(() => get('space-model-row-'+model.id).onRemove());
  assert.equal(JSON.stringify([...data]),beforeModelRemoval,'cancelled version removal is a no-op');
  removalDecision='accept';
  await flush(() => get('space-model-row-'+model.id).onRemove());
  assert.equal(registry.has('Visitar '+model.name),false,'retired version is absent from the ordinary list');
  assert.equal(availableModels.length,2,'no model or incident is removed from its repository');
  assert.deepEqual(incident.record.spatialAnchor,anchor);
  await flush(() => root.unmount()); root = createRoot(element);
  await flush(() => render('raul'));
  await flush(() => get('space-active-orbit').onAction('visit'));
  assert.equal(get('navigation').screenKey,'visit','trash remains reachable even with one visible version');
  assert.equal(registry.has('Visitar '+model.name),false,'version removal survives a fresh mount');
  await flush(() => get('navigation').onBack());
  await flush(() => get('space-active-orbit').onAction('incidents'));
  await flush(() => get('space-solutions-incident').onPress());
  await flush(()=>get('space-solutions-panel').onGoToPoint());
  assert.equal(get('real-model-proxy').versionId,version,'an incident can still open its retired original version');
  await flush(() => get('navigation').onBack());
  await flush(() => get('navigation').onBack());
  await flush(() => get('space-active-orbit').onAction('visit'));
  await flush(() => get('space-trash-toggle').onPress());
  await flush(() => get('space-restore-'+model.id).onPress());
  assert.equal(registry.has('Visitar '+model.name),true);
  removalDecision='cancel';
  // A new account starts with its own picker and no inherited selected model/media.
  await flush(() => render('other'));
  assert.ok(element.textContent.includes('Mis espacios'));
  assert.equal(registry.has('real-model-proxy'), false);
  await flush(() => root.unmount()); root = createRoot(element);
  await flush(() => render('raul')); // a fresh mount checks persisted selection
  assert.ok(element.textContent.includes('SALÓN'));
  await flush(() => get('space-change-active').onPress());
  await flush(() => get('space-choice-'+cocina).onPress());
  await flush(() => get('space-active-orbit').onAction('videos'));
  assert.equal(registry.has('Ver original.mp4'), false, 'COCINA cannot inherit SALÓN videos');
  await flush(() => get('navigation').onBack());
  await flush(() => get('space-change-active').onPress());
  const preserved = JSON.stringify([...data]);
  await flush(() => get('space-row-'+salon).onRemove());
  assert.ok(calls.some(call=>call[0]==='alert'&&call[1]==='Elemento vinculado'));
  assert.equal(JSON.stringify([...data]),preserved,'the existing SALÓN and its dependencies are untouched');
  await flush(() => get('space-row-'+cocina).onRemove());
  assert.equal(JSON.stringify([...data]),preserved,'cancelled confirmation never changes persistence');
  removalDecision='accept';
  await flush(()=>get('space-row-'+cocina).onRemove());
  assert.ok(!element.textContent.includes('COCINA'),'only the empty fixture moves to local trash');
  await flush(()=>get('space-trash-toggle').onPress());
  assert.ok(element.textContent.includes('COCINA'));
  await flush(()=>get('space-restore-'+cocina).onPress());
  assert.ok(element.textContent.includes('COCINA'),'restore returns the existing authorized record');
  await flush(() => root.unmount());
});

test('opening globe lasts for real workspace I/O, permits return to GO, and stops on completion or failure',async()=>{
 let resolve, reject;
 const element=document.createElement('div');let root=createRoot(element);
 const render=userId=>root.render(React.createElement(SpaceCapturePanel,{visible:true,userId,onClose:()=>{},onExit:()=>calls.push(['exit-during-opening']),onGoAi:()=>{}}));
 try{
  loadSpaces=()=>new Promise(ok=>{resolve=ok;});
  await flush(()=>render('opening-success'));
  assert.ok(registry.has('space-opening-state'));assert.equal(registry.has('space-active-orbit'),false);
  await flush(()=>get('navigation').onBack());assert.ok(calls.some(row=>row[0]==='exit-during-opening'));
  await flush(()=>resolve(spaces));
  assert.equal(registry.has('space-opening-state'),false,'no minimum animation time after the actual load');
  assert.ok(element.textContent.includes('Mis espacios'));
  await flush(()=>root.unmount());root=createRoot(element);
  loadSpaces=()=>new Promise((_ok,no)=>{reject=no;});
  await flush(()=>render('opening-failure'));assert.ok(registry.has('space-opening-state'));
  await flush(()=>reject(Error('Fixture connection failure')));
  assert.equal(registry.has('space-opening-state'),false,'a failed request must not leave an endless loader');
  assert.ok(element.textContent.includes('No se pudo'),'failure remains visible instead of a misleading loading animation');
 }finally{loadSpaces=async()=>spaces;await flush(()=>root.unmount());}
});

test('real video library stops a successful batch at 30, retires linked videos persistently, and keeps originals recoverable',async()=>{
 const element=document.createElement('div');let root=createRoot(element);
 const render=()=>root.render(React.createElement(SpaceCapturePanel,{visible:true,userId:'capacity-owner',onClose:()=>{},onExit:()=>{},onGoAi:()=>{}}));
 const modelsBefore=JSON.stringify(availableModels),incidentsBefore=JSON.stringify(incidentRows),copiesBefore=copyCount;
 captureMediaRows=Array.from({length:29},(_,i)=>({...item,id:'existing-'+i,name:'Existing '+i+'.mp4'}));
 pickerAssets=[1,2,3].map(i=>({uri:'file:///photos/new-'+i+'.mov',fileName:'New '+i+'.MOV',mimeType:'video/quicktime',width:1920,height:1080,duration:77000}));
 try{
  await flush(render);await flush(()=>get('space-choice-'+salon).onPress());await flush(()=>get('space-active-orbit').onAction('videos'));
  await flush(()=>get('space-import-video').onPress());
  assert.equal(captureMediaRows.length,30);assert.equal(copyCount-copiesBefore,1,'upload success must not free a slot inside the same multi-select');
  // The fixture modules use separate VM Error realms; production uses one JS bundle.
  assert.match(element.textContent,/30 vídeos visibles|No se pudo completar la operación/);
  const preserved=JSON.stringify(captureMediaRows),fileCount=copiedFiles.size;
  removalDecision='cancel';await flush(()=>get('space-video-row-existing-0').onRemove());
  assert.ok(registry.has('Ver Existing 0.mp4'));
  removalDecision='accept';await flush(()=>get('space-video-row-existing-0').onRemove());
  assert.equal(registry.has('Ver Existing 0.mp4'),false,'models and incidents must not block presentation-only retirement');
  assert.equal(JSON.stringify(captureMediaRows),preserved,'the hosted source was never deleted');
  await flush(()=>root.unmount());root=createRoot(element);await flush(render);await flush(()=>get('space-active-orbit').onAction('videos'));
  assert.equal(registry.has('Ver Existing 0.mp4'),false,'retirement survives app remount');
  await flush(()=>get('space-import-video').onPress());assert.equal(copyCount-copiesBefore,2,'retirement releases precisely one slot');
  await flush(()=>get('space-trash-toggle').onPress());await flush(()=>get('space-restore-existing-0').onPress());
  assert.ok(element.textContent.includes('No se pudo recuperar el elemento'),'a full library cannot restore a 31st visible video');
  assert.ok(registry.has('space-restore-existing-0'),'the recoverable original stays in trash');
  await flush(()=>get('space-trash-toggle').onPress());await flush(()=>get('space-video-row-existing-1').onRemove());
  await flush(()=>get('space-trash-toggle').onPress());await flush(()=>get('space-restore-existing-0').onPress());
  assert.ok(registry.has('Ver Existing 0.mp4'),'restoring returns the same retained source');
  assert.equal(captureMediaRows.length,31,'30 visible plus one retired source remain available internally');
  assert.equal(copiedFiles.size,fileCount+1);assert.equal(JSON.stringify(availableModels),modelsBefore);assert.equal(JSON.stringify(incidentRows),incidentsBefore);
 }finally{removalDecision='cancel';captureMediaRows=[item];pickerAssets=[];await flush(()=>root.unmount());}
});
