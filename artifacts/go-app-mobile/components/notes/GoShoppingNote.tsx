import {ShoppingPickupFlow} from "./ShoppingPickupFlow";
import {ShoppingListOrbitMenu} from "./ShoppingListOrbitMenu";
import { GoAiLimitNotice } from "@/components/booking-assistant/GoAiLimitNotice";
import {ShoppingOrbitControl,ShoppingOrbitContents} from "./ShoppingOrbitControl";
import { GoPressable } from "@/components/ui/GoPressable";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Keyboard, KeyboardAvoidingView, Platform, ScrollView, Share, StyleSheet, Text, TextInput, TouchableOpacity, useWindowDimensions, View, type TextInputProps, type ViewInstance } from "react-native";
import { Feather } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import * as Haptics from "expo-haptics";
import { GoAiIdentity } from "@/components/ai/GoAiIdentity";
import { assistantActivity } from "@/lib/goAiVisualState";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { GoEntry } from "@/components/AgendaOperativa";
import { GoScreenModal } from "@/components/ui/GoScreenModal";
import { GO_NAVIGATION_SIZE } from "@/components/ui/GoCloseButton";
import { GoCloseButton } from "@/components/ui/GoCloseButton";
import { GoNavigationFloating } from "@/components/ui/GoNavigationFloating";
import { useGoNoteKeyboard } from "@/hooks/useGoNoteKeyboard";
import { useBookingVoice } from "@/hooks/useBookingVoice";
import { useAdminAccess } from "@/contexts/GoAdminAccessContext";
import { useGoView } from "@/contexts/GoViewContext";
import { useGoNotification } from "@/contexts/GoNotificationContext";
import type { TaskScope } from "@/lib/goTaskReminders";
import { subscribeGoLog, getGoLogSnapshot } from "@/lib/goLogStore";
import { noteInScope } from "@/lib/unifiedNotes";
import { createShoppingList, deleteShoppingList, oldShoppingNotes, renameShoppingList, restoreShoppingNote, runShoppingOperation, shoppingRecoveryCopies, recoverShoppingNotes, shoppingConflictReview, openShoppingView, shoppingListsView, chooseShoppingList, ShoppingNoteDeletedError, type ShoppingListCreation } from "@/lib/shoppingNoteStore";
import { shoppingConflictLabel, shoppingRecoveryValue, type ShoppingRecoveryReview, type ShoppingRecoveryChoices } from "@/lib/shoppingRecovery";
import { SHOPPING_UNITS, shoppingDecimal, isShoppingQuantity, legacyShoppingCandidates, SHOPPING_QUANTITY_ERROR, sameShoppingPresentation, shoppingEditor, shoppingEstimate, shoppingId, shoppingName, shoppingPresentationPrice, stepShoppingDraftQuantity, stepShoppingQuantity, suggestShoppingCategory, visibleShopping, groupedShopping,
  SHOPPING_CATEGORIES, emptyShopping, type ShoppingDocument, type ShoppingEditorDraft, type ShoppingFilter, type ShoppingItem, type ShoppingOperation, type ShoppingCatalogReference } from "@/lib/shoppingNote";
import { SHOPPING_ORBITS, SHOPPING_ENTRANCES, shoppingCommand, shoppingOrbitLayout, shoppingOrbitTypography, shoppingRoute } from "@/lib/shoppingExperience";
import { shoppingCatalogGroups, shoppingPersonalCatalog, shoppingEntrance, shoppingCatalogItem, shoppingFavorites } from "@/lib/shoppingCatalog";
import { shoppingProductArt } from "@/lib/shoppingProductArt";
import { initialShoppingLandingText, shoppingLandingRows, shoppingShortcutLayout, clipShoppingContent, shoppingCircleObstacles, type ShoppingLandingText } from "@/lib/shoppingScreenLayout";
import { shoppingShareText } from "@/lib/shoppingShare";
import { ShoppingProductRow } from "./ShoppingProductRow";
import { ShoppingPersonalPanel, ShoppingBudgetSummary, type ShoppingPersonalMode } from "./ShoppingPersonalPanel";
import { SHOPPING_DISPLAY_UNITS, convertShoppingMeasure, multiplyShoppingMeasure } from "@/lib/shoppingMeasures";
import { ShoppingCatalogChoice } from "./ShoppingCatalogChoice";
import { ShoppingReorderHandle, ShoppingReorderRow, ShoppingReorderSurface } from "./ShoppingReorderSurface";

export type ShoppingActionsPresenter = (listId:string, read:()=>GoEntry|null, save:(op:Extract<ShoppingOperation,{type:"command"}>)=>Promise<GoEntry>, close:()=>void) => React.ReactNode;
type Props={visible:boolean;scope:TaskScope|null;ready:boolean;handedness:"left"|"right";onClose:()=>void;onGoToLanding?:()=>void;closeRequested?:boolean;initialListId?:string;presentCentralActions?:ShoppingActionsPresenter};
type InputOperation=ShoppingOperation extends infer O?O extends ShoppingOperation?Omit<O,"operationId">:never:never;
const decimal=(n:number)=>n.toLocaleString("es-ES",{maximumFractionDigits:3});
const money=(n:number,currency:string)=>n.toLocaleString("es-ES",{minimumFractionDigits:2,maximumFractionDigits:2})+" "+(currency==="EUR"?"€":currency);
// Only view position is cached; product data always comes from the verified canonical store.
const shoppingPositions=new Map<string,number>();
export function GoShoppingNote({visible,scope,ready:scopeReady,handedness,onClose,onGoToLanding,closeRequested,initialListId,presentCentralActions}:Props){
  const [centralList,setCentralList]=useState<string|null>(null);
  useEffect(()=>{setCentralList(null);},[visible,scope?.userId,scope?.context]);
  const admin=useAdminAccess(),view=useGoView();
  const {deviceHaptics}=useGoNotification();
  const isAdminView=view.view==="ADMIN";
  const authorizedAdmin=!!scope && view.isAdminView && admin.allowed
    && !admin.checking && !admin.unavailable && admin.userId===scope.userId;
  const personalScope=scope?.context==="live:USER" || scope?.context==="demo:USER";
  const businessScope=scope?.context==="live:BUSINESS" || /^demo:BUSINESS:[^:]+$/.test(scope?.context??"");
  // A retained scope from the previous view must never activate its lists or actions.
  const ready=scopeReady && (isAdminView ? authorizedAdmin && scope?.context==="live:ADMIN"
    : view.view==="USER" ? personalScope : view.view==="BUSINESS" && businessScope);
  const changingScope=scopeReady && !!scope && (isAdminView && authorizedAdmin && scope.context!=="live:ADMIN"
    || view.view==="USER" && !personalScope || view.view==="BUSINESS" && !businessScope);
  const accessMessage=!scopeReady || (isAdminView && admin.checking) || changingScope
    ? "Verificando tu acceso a Compras…"
    : !scope ? "Inicia sesión en GO para usar Compras."
    : isAdminView && admin.unavailable ? "No se pudo verificar el acceso ADMIN a Compras."
    : isAdminView ? "Necesitas acceso ADMIN verificado para usar Compras."
    : "No se pudo verificar el acceso a Compras en este perfil.";
  const insets=useSafeAreaInsets(),keyboard=useGoNoteKeyboard(visible);
  const viewport=useWindowDimensions();
  const frameRef=useRef<ViewInstance>(null),actionsRef=useRef<ViewInstance>(null),shortcutsRef=useRef<ViewInstance>(null),orbitRef=useRef<ViewInstance>(null),headerRef=useRef<ViewInstance>(null),listViewportRef=useRef<ViewInstance>(null),utilityContentRef=useRef<ViewInstance>(null),utilityViewportRef=useRef<ViewInstance>(null),orbitViewportRef=useRef<ViewInstance>(null);
  const [actionsHeight,setActionsHeight]=useState(68),[landingDockHeight,setLandingDockHeight]=useState(68+44+8+4),[searchRowHeight,setSearchRowHeight]=useState(44);
  const orbitalControls=useRef(new Map<string,ViewInstance>());
  const registerOrbitControl=(id:string,node:ViewInstance|null)=>{if(node)orbitalControls.current.set(id,node);else orbitalControls.current.delete(id);};
  const fontScaleRef=useRef(viewport.fontScale);fontScaleRef.current=viewport.fontScale;
  const [shortcutText,setShortcutText]=useState({scale:viewport.fontScale,...initialShoppingLandingText(viewport.fontScale)});
  const recordShortcutText=(key:keyof ShoppingLandingText,width:number)=>{
    const scale=viewport.fontScale;if(!Number.isFinite(width)||width<=0||fontScaleRef.current!==scale)return;
    setShortcutText(old=>{const current=old.scale===scale?old:{scale,...initialShoppingLandingText(scale)};return Math.abs(current[key]-width)<.5?current:{...current,[key]:width};});
  };
  const obstacleMeasure=useRef(0);
  const [navigationObstacles,setNavigationObstacles]=useState<{x:number;y:number;width:number;height:number}[]>([]);
  const measureNavigationObstacles=()=>{const token=++obstacleMeasure.current;frameRef.current?.measureInWindow((fx,fy)=>{
    const orbitNodes=orbitRef.current?[...orbitalControls.current.values()]:[];
    const nodes=(orbitHome?[...orbitNodes,shortcutsRef.current,actionsRef.current]:[shortcutsRef.current,actionsRef.current,...orbitNodes,headerRef.current,listViewportRef.current,utilityContentRef.current]).filter((node):node is ViewInstance=>!!node);
    if(!nodes.length)return;
    const measure=(viewport?:{x:number;y:number;width:number;height:number})=>{
      const rects:{x:number;y:number;width:number;height:number}[]=[];let remaining=nodes.length;
      nodes.forEach(node=>node.measureInWindow((x,y,width,height)=>{
        const rect=orbitHome&&node===actionsRef.current?{x:x+(handedness==="left"?64:0),y,width:Math.max(0,width-64),height}:{x,y,width,height};
        const measured=orbitHome&&orbitNodes.includes(node)?shoppingCircleObstacles(rect):[rect];
        for(const rect of measured){const nativeRect=(node===utilityContentRef.current||orbitNodes.includes(node))&&viewport?clipShoppingContent(rect,viewport):rect;
          if(nativeRect.width>0&&nativeRect.height>0)rects.push({...nativeRect,x:nativeRect.x-fx,y:nativeRect.y-fy-insets.top-48});}
        if(!--remaining&&mounted.current&&token===obstacleMeasure.current)setNavigationObstacles(old=>JSON.stringify(old)===JSON.stringify(rects)?old:rects);
      }));
    };
    const clippingViewport=utilityContentRef.current?utilityViewportRef.current:orbitRef.current?orbitViewportRef.current:null;
    if(clippingViewport)clippingViewport.measureInWindow((x,y,width,height)=>measure({x,y,width,height}));else measure();
  });};
  const [entry,setEntry]=useState<GoEntry|null>(null),[listRows,setLists]=useState<GoEntry[]>([]),[listName,setListName]=useState(""),[error,setError]=useState(""),[restoreId,setRestoreId]=useState<string|null>(null),[loading,setLoading]=useState(false),[busy,setBusy]=useState(false);
  const lists=ready&&scope?listRows.filter(row=>noteInScope(row,scope)):[];
  const [recovery,setRecovery]=useState<ShoppingRecoveryReview|null>(null),[recoveryChoices,setRecoveryChoices]=useState<ShoppingRecoveryChoices>({}),[recoveryOpen,setRecoveryOpen]=useState(false);
  function captureShoppingError(value:unknown){
    const review=shoppingConflictReview(value);
    if(review){setRecovery(review);setRecoveryChoices({});setLists(review.merged);setEntry(previous=>review.merged.find(row=>row.id===previous?.id)||review.merged.find(row=>!row.deleted&&row.estado!=="rechazado")||previous);setError("Revisa los cambios de la lista antes de guardar.");}
    else setError((value as Error).message);
  }
  const [pickupOpen,setPickupOpen]=useState(false);
  const pickupNavigation=useRef<{back:()=>void;close:()=>void}|null>(null);
  const [filter,setFilter]=useState<ShoppingFilter>("all"),[arrange,setArrange]=useState(false),[dragging,setDragging]=useState(false);
  const [editor,setEditor]=useState<ShoppingEditorDraft|null>(null),[draftStatus,setDraftStatus]=useState(""),[next,setNext]=useState<string[]|null>(null);
  const [repeat,setRepeat]=useState<{purchaseId:string;ids:string[]}|null>(null);
  const [oldNotes,setOldNotes]=useState<GoEntry[]>([]),[legacy,setLegacy]=useState<GoEntry|null>(null),[legacySelected,setLegacySelected]=useState<string[]>([]);
  const [retry,setRetry]=useState(0),scroll=useRef<React.ElementRef<typeof ScrollView>>(null),editScroll=useRef<React.ElementRef<typeof ScrollView>>(null);
  const [screen,setScreen]=useState<"list"|"add">("add"),[orbit,setOrbit]=useState<string|null>(null),[subgroup,setSubgroup]=useState<string|null>(null),[more,setMore]=useState(false);
  const [searchQuery,setSearchQuery]=useState("");
  const [catalogSelection,setCatalogSelection]=useState<ShoppingCatalogReference[]>([]),[catalogMessage,setCatalogMessage]=useState("");
  const [creatingList,setCreatingList]=useState(false),[newListTitle,setNewListTitle]=useState("");
  const catalogCreation=useRef<{name:string;request:ShoppingListCreation}|null>(null);
  const catalogSelectionRef=useRef(catalogSelection);catalogSelectionRef.current=catalogSelection;
  const [utility,setUtility]=useState<"lists"|"store"|"route"|"map"|"history"|"assistant"|"location"|ShoppingPersonalMode|null>(null),[utilityItem,setUtilityItem]=useState<ShoppingItem|null>(null);
  const [editorDetails,setEditorDetails]=useState(false);
  const pendingFinish=useRef(new Map<string,Extract<InputOperation,{type:"finish"}>>());
  const [storeName,setStoreName]=useState(""),[aisle,setAisle]=useState(""),[command,setCommand]=useState(""),[answer,setAnswer]=useState("");
  const commandLock=useRef(false),voiceIdentity=useRef("");
  const assistantFromLists=useRef(false);
  const mounted=useRef(true),generation=useRef(0),lock=useRef(false),draftSequence=useRef(0),draftRef=useRef(editor);draftRef.current=editor;
  const retries=useRef(new Map<string,string>());
  const rowContacts=useRef(new Map<string,{consumed:boolean;released:boolean}>());
  const rowContact=(id:string)=>{let contact=rowContacts.current.get(id);if(!contact){contact={consumed:false,released:false};rowContacts.current.set(id,contact);}return contact;};
  useEffect(()=>{pendingFinish.current.clear();},[scope?.userId,scope?.context]);
  const identity=JSON.stringify(scope),latest=useRef({scope,ready,visible,identity});latest.current={scope,ready,visible,identity};
  const editorTarget=useRef<string|undefined>(undefined),catalogEditor=useRef(false);
  const currentEntry=useRef(entry);currentEntry.current=entry;
  const active=(expected:string,epoch:number)=>mounted.current&&latest.current.visible&&latest.current.ready&&latest.current.identity===expected&&generation.current===epoch;
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;generation.current++;};},[]);
  useEffect(()=>{
    const epoch=++generation.current;setCreatingList(false);setListName("");assistantFromLists.current=false;setNewListTitle("");catalogCreation.current=null;setEntry(null);setRecovery(null);setRecoveryChoices({});setRecoveryOpen(false);setLists([]);setEditor(null);setRepeat(null);setNext(null);setLegacy(null);setOldNotes([]);setError("");setRestoreId(null);setFilter("all");setArrange(false);setBusy(false);setScreen("add");setOrbit(null);setSubgroup(null);setSearchQuery("");setCatalogSelection([]);setCatalogMessage("");setUtility(null);setAnswer("");setCommand("");lock.current=false;retries.current.clear();rowContacts.current.clear();draftSequence.current++;
    if(!visible||!ready||!scope)return;
    const expected=identity,valid=()=>active(expected,epoch);setLoading(true);
    void openShoppingView(scope,valid,initialListId).then(async view=>{
      const old=await oldShoppingNotes(scope,valid);if(!valid())return;const row=view.entry;setEntry(row);setLists(view.lists);setRecovery(view.recovery);setRestoreId(view.unavailableListId);setEditor(null);setOldNotes(old);
      setDraftStatus(row?.note?.shopping?.pendingEditor?"Borrador recuperado del teléfono. Revisa y guarda el producto.":"");
    }).catch(async e=>{if(valid()){captureShoppingError(e);setRestoreId(e instanceof ShoppingNoteDeletedError?e.noteId:null);}}).finally(()=>{if(valid())setLoading(false);});
    return()=>{generation.current++;};
  },[visible,ready,identity,retry,initialListId]);
  useEffect(()=>{setPickupOpen(false);},[visible,identity,initialListId]);
  const observedLocalLists=useRef("");
  useEffect(()=>subscribeGoLog(()=>{
    const current=currentEntry.current,owner=latest.current.scope;if(!latest.current.visible||!latest.current.ready||!owner)return;
    const signature=JSON.stringify(getGoLogSnapshot().filter(row=>noteInScope(row,owner)&&row.note?.shopping));
    if(signature===observedLocalLists.current)return;observedLocalLists.current=signature;
    if(!current||!noteInScope(current,owner))return;
    const expected=latest.current.identity,epoch=generation.current,valid=()=>active(expected,epoch);
    void openShoppingView(owner,valid,current.id).then(result=>{if(!valid())return;setEntry(result.entry);setLists(result.lists);setRecovery(result.recovery);setRestoreId(result.unavailableListId);if(!result.entry)setScreen("add");}).catch(e=>{if(valid())captureShoppingError(e);});
  }),[]);
  const validView=visible&&ready&&scope&&entry&&!entry.deleted&&entry.estado!=="rechazado"&&noteInScope(entry,scope);
  // Read-only catalogue projection. No GO entry, storage key or active list is created for browsing.
  const catalogue=React.useMemo(()=>{
    const items=new Map<string,ShoppingItem>();
    for(const row of lists)for(const item of row.note?.shopping?.items??[]){const old=items.get(item.id);if(!old||(item.catalogStamp??0)>(old.catalogStamp??0)||(item.catalogStamp??0)===(old.catalogStamp??0)&&item.revision>old.revision)items.set(item.id,item);}
    return {...emptyShopping(),items:[...items.values()].map(item=>({...item,selected:false,bought:false}))};
  },[listRows,identity,ready]);
  const doc=visible&&ready&&scope?(validView?entry.note?.shopping:catalogue):undefined;
  const listTitle=validView?entry.note?.title||"Compras":"Sin lista activa";
  const editorDocument=editorTarget.current&&editorTarget.current!==entry?.id?lists.find(row=>row.id===editorTarget.current)?.note?.shopping:doc;
  const editorItem=editor&&editorDocument?.items.find(item=>item.id===editor.id);
  const editorPrice=editorItem?shoppingPresentationPrice(editorItem,doc?.store):undefined;
  async function operate(input:InputOperation,blocking=true,targetListId=entry?.id){
    if(!scope||!ready)throw Error("Espera a verificar tu acceso a Compras.");
    if(!validView||!entry){const message="Selecciona o crea una lista en Mis listas antes de guardar. Tu selección sigue disponible.";setError(message);throw Error(message);}
    if(blocking&&lock.current)throw Error("Espera a que termine el guardado.");
    const expected=identity,epoch=generation.current,valid=()=>active(expected,epoch);
    const signature=JSON.stringify([targetListId,input]),operationId=retries.current.get(signature)||shoppingId();retries.current.set(signature,operationId);
    if(blocking){lock.current=true;setBusy(true);}setError("");
    try{
      const result=await runShoppingOperation(scope,valid,{...input,operationId} as ShoppingOperation,targetListId);retries.current.delete(signature);
      if(valid()){setRecovery(null);setRecoveryOpen(false);if(result.id===entry.id)setEntry(old=>(old?.note?.revision||0)>result.note!.revision?old:result);setLists(old=>input.type==="preferences"||input.type==="favorite"?getGoLogSnapshot().filter(row=>noteInScope(row,scope)&&row.note?.shopping!==undefined):old.map(row=>row.id===result.id?result:row));}
      return result;
    }catch(e){if(valid())captureShoppingError(e);throw e;}
    finally{if(blocking){lock.current=false;if(valid())setBusy(false);}}
  }
  async function personalOperation(input:InputOperation){
    if(input.type==="finish"){const listId=entry?.id;if(!listId)throw Error("Selecciona una lista.");if(!pendingFinish.current.has(listId))pendingFinish.current.set(listId,input);const result=await operate(pendingFinish.current.get(listId)!,true,listId);pendingFinish.current.delete(listId);return result;}
    return operate(input);
  }
  const action=(input:InputOperation)=>{void operate(input,false).catch(()=>{});};
  function writeDraft(draft:ShoppingEditorDraft){
    draftRef.current=draft;setEditor(draft);setDraftStatus("Guardando borrador…");const sequence=++draftSequence.current;
    if(editorDocument?.pendingEditor&&editorDocument.pendingEditor.id!==draft.id){setDraftStatus("Otro borrador sigue guardado. Este producto se guardará al confirmar.");return;}
    void operate({type:"draft",draft},false,editorTarget.current??entry?.id).then(()=>{if(sequence===draftSequence.current)setDraftStatus("Borrador guardado en el teléfono.");})
      .catch(()=>{if(sequence===draftSequence.current)setDraftStatus("Borrador pendiente de guardar. Reintenta antes de salir.");});
  }
  function change(patch:Partial<ShoppingEditorDraft>){
    const draft=draftRef.current;if(!draft)return;
    setError("");
    const originalQuantity=draft.originalQuantity??(patch.quantity!==undefined&&draft.quantity&&!/^\d+$/.test(draft.quantity)?draft.quantity:undefined);
    writeDraft({...draft,...patch,originalQuantity});
  }
  function stepDraftQuantity(direction:-1|1){
    const draft=draftRef.current;if(!draft)return;
    const quantity=stepShoppingDraftQuantity(draft.quantity,direction);
    if(quantity!==undefined)change({quantity});
  }
  function startEditor(item?:ShoppingItem,name="",category?:ShoppingItem["category"],unit?:ShoppingItem["unit"],suggestedQuantity?:string,targetListId=entry?.id,fromCatalog=false){
    if(busy||dragging)return;setEditorDetails(false);
    if(!validView){setError("Selecciona o crea una lista en Mis listas antes de editar productos.");return;}
    setNext(null);setLegacy(null);setArrange(false);setMore(false);setError("");
    editorTarget.current=targetListId;catalogEditor.current=fromCatalog;
    const pending=(targetListId===entry?.id?doc:lists.find(row=>row.id===targetListId)?.note?.shopping)?.pendingEditor;
    const draft=item&&pending?.id===item.id&&pending.expectedRevision===item.revision?pending:shoppingEditor(item);
    const previous=draft.quantity.replace(".",",");
    writeDraft({...draft,quantity:suggestedQuantity??previous,originalQuantity:draft.originalQuantity??(suggestedQuantity!==undefined&&!/^\d+$/.test(previous)?previous:undefined),...(fromCatalog?{catalogOnly:true,customCatalog:true}:{}),...(!item?{name,category:category||suggestShoppingCategory(name,doc!),unit:unit||"unidades",store:doc?.store||""}:{})});
  }
  function leaveCatalog(next:()=>void){
    if(!catalogSelectionRef.current.length){next();return;}
    Alert.alert("Productos sin guardar","Los productos marcados todavía no están en la lista. ¿Descartar esta selección?",[{text:"Seguir eligiendo",style:"cancel"},{text:"DESCARTAR",style:"destructive",onPress:()=>{catalogSelectionRef.current=[];setCatalogSelection([]);setCatalogMessage("");next();}}]);
  }
  function back(){
    if(busy||dragging)return;
    if(recoveryOpen){setRecoveryOpen(false);return;}
    if(keyboard.isActive()){void keyboard.dismiss();return;}
    if(creatingList){setCreatingList(false);return;}
    if(utility){voice.abort();if(utility==="assistant"&&assistantFromLists.current){assistantFromLists.current=false;setUtility("lists");return;}setUtility(null);setUtilityItem(null);if(!validView)setScreen("add");return;}
    if(editor&&draftStatus.startsWith("Borrador pendiente")){setError("No se guardó el borrador. Reintenta.");return;}
    if(editor&&draftStatus==="Guardando borrador…")return;
    if(editor){setEditor(null);draftRef.current=null;setError("");return;}
    if(next){setNext(null);return;}if(legacy){setLegacy(null);return;}if(arrange){setArrange(false);return;}
    if(screen==="add"){
      if(subgroup){setSubgroup(null);return;}
      if(orbit){setOrbit(null);return;}
      return;
    }
    setScreen("add");setOrbit(null);setSubgroup(null);setMore(false);
  }
  function closeShopping(){
    if(busy||dragging)return;
    if(keyboard.isActive()){void keyboard.dismiss();return;}
    if(editor&&(draftStatus==="Guardando borrador…"||draftStatus.startsWith("Borrador pendiente"))){setError("Espera a guardar el borrador antes de cerrar.");return;}
    leaveCatalog(onGoToLanding??onClose);
  }
  // Native floating controls may retain a press callback across a screen transition.
  // Dispatch through the current screen state, and reserve application exit for X.
  const navigationActions=useRef({back,close:closeShopping});navigationActions.current={back,close:closeShopping};
  const navigateBack=useCallback(()=>{if(mounted.current&&latest.current.visible&&latest.current.ready)navigationActions.current.back();},[]);
  const navigateClose=useCallback(()=>{if(mounted.current&&latest.current.visible&&latest.current.ready)navigationActions.current.close();},[]);
  useEffect(()=>{if(closeRequested)navigateBack();},[closeRequested,navigateBack]);
  async function save(){
    const draft=draftRef.current;if(!doc||!draft||lock.current)return;
    const expected=identity,epoch=generation.current;
    try{
      await operate({type:"saveItem",draft},true,editorTarget.current??entry?.id);if(!active(expected,epoch))return;draftSequence.current++;setEditor(null);draftRef.current=null;if(draft.catalogOnly||catalogEditor.current){setScreen("add");if(!orbit)setOrbit(shoppingEntrance(draft.name,draft.category,true)??"review");}else{setScreen("list");setOrbit(null);}Keyboard.dismiss();
    }catch(e){if(active(expected,epoch))setError((e as Error).message);}
  }
  function chooseCatalog(name:string,category:ShoppingItem["category"],id?:string,sourceListId?:string){
    if(!doc||busy)return;
    if(catalogCreation.current){setError("Hay un guardado pendiente. Pulsa GUARDAR para reintentarlo.");setCreatingList(true);return;}
    const existing=id?doc.items.find(i=>i.id===id):shoppingCatalogItem(doc,category,name);
    if(existing?.selected)return;
    const source=sourceListId?lists.find(row=>row.id===sourceListId)?.note?.shopping?.items.find(item=>item.id===id):undefined;
    sourceListId=sourceListId||(!validView&&id?lists.find(row=>row.note?.shopping?.items.some(item=>item.id===id))?.id:undefined);
    const product={name,category,id:existing?.id??id,sourceListId:sourceListId!==entry?.id?sourceListId:undefined,quantity:existing?.quantity??source?.quantity??1};
    setCatalogMessage("");
    const previous=catalogSelectionRef.current;
    const selected=!previous.some(p=>sameCatalogChoice(p,product));
    const next=selected?[...previous,product]:previous.filter(p=>!sameCatalogChoice(p,product));
    catalogSelectionRef.current=next;setCatalogSelection(next);
    if(selected&&deviceHaptics)void Haptics.selectionAsync().catch(()=>{});
  }
  async function saveCatalog(name?:string){
    const products=catalogSelectionRef.current;if(!products.length||lock.current||!scope||!ready)return;
    if(!validView&&!catalogCreation.current&&!name?.trim()){setCreatingList(true);setError("");return;}
    const expected=identity,epoch=generation.current,valid=()=>active(expected,epoch);
    lock.current=true;setBusy(true);setError("");
    try{
      let result:GoEntry;
      if(catalogCreation.current||!validView){
        if(!catalogCreation.current)catalogCreation.current={name:name!.trim(),request:{id:shoppingId(),operation:{type:"addCatalog",operationId:shoppingId(),products:JSON.parse(JSON.stringify(products))}}};
        const pending=catalogCreation.current;
        result=await createShoppingList(scope,valid,pending.name,pending.request);
      }else result=await operate({type:"addCatalog",products},false);
      if(!valid())return;
      currentEntry.current=result;setEntry(result);setLists(old=>old.some(row=>row.id===result.id)?old.map(row=>row.id===result.id?result:row):[result,...old]);
      catalogCreation.current=null;catalogSelectionRef.current=[];setCatalogSelection([]);setCreatingList(false);setNewListTitle("");
      setCatalogMessage("Selección guardada en «"+(result.note?.title||"Compras")+"».");setSubgroup(null);setOrbit(null);setSearchQuery("");setScreen("add");Keyboard.dismiss();
    }catch(e){if(valid())captureShoppingError(e);}
    finally{if(valid()){lock.current=false;setBusy(false);}}
  }
  function sameCatalogChoice(a:ShoppingCatalogReference,b:ShoppingCatalogReference){return a.id&&b.id?a.id===b.id:a.category===b.category&&shoppingName(a.name)===shoppingName(b.name);}
  const selectedCatalog=(name:string,category:ShoppingItem["category"],id?:string)=>catalogSelection.find(p=>sameCatalogChoice(p,{name,category,id}));
  const prepared=(name:string,category:ShoppingItem["category"],id?:string)=>!!selectedCatalog(name,category,id);
  function stepCatalogQuantity(name:string,category:ShoppingItem["category"],id:string|undefined,direction:-1|1){
    if(catalogCreation.current){setError("Hay un guardado pendiente. Pulsa GUARDAR para reintentarlo.");setCreatingList(true);return;}
    const next=catalogSelectionRef.current.map(product=>{
      if(!sameCatalogChoice(product,{name,category,id}))return product;
      const quantity=stepShoppingQuantity(String(product.quantity??1),direction);
      return quantity===undefined?product:{...product,quantity:Number(quantity)};
    });
    catalogSelectionRef.current=next;setCatalogSelection(next);
  }
  const quantityControl=(name:string,category:ShoppingItem["category"],id?:string)=>({quantity:selectedCatalog(name,category,id)?.quantity,onStepQuantity:(direction:-1|1)=>stepCatalogQuantity(name,category,id,direction)});
  function catalogFavorite(product:ShoppingCatalogReference,fallback=false){
    const source=product.sourceListId?lists.find(row=>row.id===product.sourceListId)?.note?.shopping?.items.find(i=>i.id===product.id):undefined;
    const existing=(product.id?doc?.items.find(i=>i.id===product.id):doc&&shoppingCatalogItem(doc,product.category,product.name))??(source?doc?.items.find(i=>sameShoppingPresentation(i,source)):undefined);
    const favorite=existing?.favorite??fallback;
    return {favorite,favoriteDisabled:busy,onToggleFavorite:()=>{if(!doc||lock.current)return;return operate(existing?{type:"favorite",id:existing.id,value:!favorite}:{type:"favorite",product,value:!favorite}).catch(()=>{});}};
  }
  async function runCommand(text:string){
    const current=validView?currentEntry.current?.note?.shopping:undefined;if(!current){setAnswer("Selecciona o crea una lista en Mis listas antes de guardar cambios.");return;}if(commandLock.current||!latest.current.ready)return;
    const expected=identity,epoch=generation.current;commandLock.current=true;
    try{const plan=shoppingCommand(current,text,{catalog:catalogue});
      const execute=async()=>{if(!active(expected,epoch))return;if(plan.switchListName){const matches=lists.filter(row=>!row.deleted&&row.estado!=="rechazado"&&shoppingName(row.note?.title||"")===shoppingName(plan.switchListName!));if(matches.length!==1){setAnswer(matches.length?"Hay varias listas con ese nombre. Elígela en Mis listas.":"No encuentro esa lista. Revisa Mis listas.");return;}await openList(matches[0].id);setAnswer("Lista activa: "+matches[0].note?.title);return;}if(plan.suggestions){setUtility("suggestions");return;}for(const op of plan.operations||[])await operate(op,false);if(active(expected,epoch)){setAnswer(plan.confirm?"Producto retirado; se conservan sus datos.":plan.message);if(plan.route)setUtility("route");}};
      if(plan.confirm)Alert.alert("GO Compras",plan.message,[{text:"Cancelar",style:"cancel"},{text:"RETIRAR",onPress:()=>{void execute().catch(()=>{});}}]);
      else await execute();
    }catch(e){if(active(expected,epoch))setAnswer((e as Error).message);}finally{commandLock.current=false;}
  }
  const voice=useBookingVoice(text=>{if(latest.current.visible&&voiceIdentity.current===latest.current.identity){setCommand(text);void runCommand(text);}},{directRecognition:{locale:"es-ES"}});
  useEffect(()=>{voice.abort();},[identity,visible]);
  useEffect(()=>{if(utility!=="assistant")voice.abort();},[utility]);
  const isListMenuAction=(id?:string)=>utility==="lists"&&["shopping-list-create","shopping-list-rename","shopping-list-share","shopping-list-delete"].includes(id??"");
  const button=(label:string,onPress:()=>void|Promise<unknown>,testID?:string,selected=false,disabled=false,compact=false)=><GoPressable testID={testID} accessibilityRole="button" accessibilityState={{selected,disabled:disabled||busy}} disabled={disabled||busy} onPress={onPress}
    style={[s.button,compact&&s.compactButton,isListMenuAction(testID)&&s.listTab,compact&&testID==="shopping-list-delete"&&s.destructiveButton,selected&&s.chosen,(disabled||busy)&&{opacity:.45}]}><Text testID={isListMenuAction(testID)?testID+"-label":undefined} numberOfLines={isListMenuAction(testID)?1:undefined} adjustsFontSizeToFit={isListMenuAction(testID)} minimumFontScale={.7} style={[s.buttonText,compact&&s.compactButtonText,isListMenuAction(testID)&&s.listTabText,isListMenuAction(testID)&&s.fittedListLabel,compact&&testID==="shopping-list-delete"&&s.destructiveText,selected&&{color:"#fff"}]}>{label}</Text></GoPressable>;
  const navButton=(id:string,label:string,icon:React.ComponentProps<typeof Feather>["name"],onPress:()=>void,selected=false)=><TouchableOpacity testID={id} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{selected,disabled:busy||dragging}} disabled={busy||dragging} onPress={onPress} style={[s.navItem,{minWidth:Math.max(44,44*viewport.fontScale),flexBasis:Math.max(44,44*viewport.fontScale)},selected&&s.navSelected]}><Feather name={icon} size={22} color={selected?"#fff":"#173a68"}/><Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={.8} style={[s.navText,selected&&{color:"#fff"}]}>{label}</Text></TouchableOpacity>;
  const checkButton=(label:string,checked:boolean,onPress:()=>void,testID?:string)=><TouchableOpacity testID={testID} accessibilityRole="checkbox" accessibilityLabel={label} accessibilityState={{checked,disabled:busy}} disabled={busy} onPress={onPress} style={[s.button,checked&&s.checked]}><Text style={s.text}>{checked?"☑":"☐"} {label}</Text></TouchableOpacity>;
  const field=(key:keyof ShoppingEditorDraft,label:string,extra:TextInputProps={})=><View style={{gap:4}}><Text style={s.label}>{label}</Text><TextInput testID={"shopping-field-"+key} accessibilityLabel={label} value={String(editor?.[key]??"")} editable={!busy} onChangeText={value=>change({[key]:value})}
    onFocus={event=>{if(event.target!==undefined)editScroll.current?.scrollResponderScrollNativeHandleToKeyboard(event.target,12,true);}} style={s.input} {...extra}/></View>;
  function reorder(source:{id:string;kind:string;group:string},target:{id:string}){
    if(!doc||busy)return;
    if(source.kind==="column"){
      const ids=[...doc.categoryOrder],from=ids.indexOf(source.id as typeof ids[number]),to=ids.indexOf(target.id as typeof ids[number]);if(from<0||to<0)return;
      ids.splice(to,0,ids.splice(from,1)[0]);action({type:"reorderCategories",ids});
    }else{
      const group=doc.items.filter(i=>i.category===source.group).sort((a,b)=>a.order-b.order||a.id.localeCompare(b.id));
      const ids=group.map(i=>i.id),from=ids.indexOf(source.id),to=ids.indexOf(target.id);if(from<0||to<0)return;ids.splice(to,0,ids.splice(from,1)[0]);
      action({type:"reorderItems",category:source.group as ShoppingItem["category"],ids});
    }
  }
  const totals=doc?shoppingEstimate(doc):{totals:{},unknown:0},pickedTotals=doc?shoppingEstimate(doc,true):{totals:{},unknown:0},items=doc?.items||[];
  const withoutPrice=totals.unknown-items.filter(item=>item.selected&&!isShoppingQuantity(item.quantity)).length;
  const measurePreview=(()=>{try{const raw=editor?.measureQuantity??editor?.packageQuantity;if(!editor||!raw?.trim())return null;const measured=convertShoppingMeasure(shoppingDecimal(raw)!,editor.measureUnit??editor.packageUnit);const total=multiplyShoppingMeasure(measured.quantity,String(Number(editor.quantity)));return Number.isFinite(total)&&total>0?total.toLocaleString("es-ES",{maximumFractionDigits:9})+" "+measured.unit+" en total":null;}catch{return null;}})();
  const originalQuantity=editor?.originalQuantity??(editor?.quantity&&!/^\d+$/.test(editor.quantity)?editor.quantity:undefined);
  const personalMode=(["preferences","finish","suggestions","compare","teso"] as const).includes(utility as ShoppingPersonalMode)?utility as ShoppingPersonalMode:null;
  const personalTitles:Record<ShoppingPersonalMode,string>={preferences:"Presupuesto y preferencias",finish:"Finalizar compra",suggestions:"Compras habituales",compare:"Comparar mi compra",teso:"Valoración TESO"};
  const panel=!!editor||!!next||!!legacy||!!utility,adding=screen==="add",listHome=!!doc&&!panel&&!adding,orbitHome=!!doc&&adding&&!panel&&!orbit;
  const verticalNavigation=orbitHome||listHome||utility==="assistant"||utility==="lists"||!!personalMode;
  const listsHome=utility==="lists";
  const primaryFullWidth=orbitHome||listHome, fullWidthDock=primaryFullWidth||listsHome, navigationSize=orbitHome?56:GO_NAVIGATION_SIZE;
  const navigationWidth=verticalNavigation?navigationSize:GO_NAVIGATION_SIZE*2+8;
  const navigationHeight=verticalNavigation?navigationSize*2+8:GO_NAVIGATION_SIZE;
  const listRail=GO_NAVIGATION_SIZE+12;
  const [listMenuWidth,setListMenuWidth]=useState(Math.max(160,viewport.width-insets.left-insets.right-24-listRail));
  useEffect(()=>setListMenuWidth(Math.max(160,viewport.width-insets.left-insets.right-24-listRail)),[viewport.width,insets.left,insets.right,listRail]);
  const favoriteItems=shoppingFavorites(catalogue);
  const favoriteSource=(item:ShoppingItem)=>lists.filter(row=>row.note?.shopping?.items.some(i=>i.id===item.id)).sort((a,b)=>{const x=a.note!.shopping!.items.find(i=>i.id===item.id)!,y=b.note!.shopping!.items.find(i=>i.id===item.id)!;return (y.catalogStamp||0)-(x.catalogStamp||0)||y.revision-x.revision;})[0]?.id;
  const personalCatalog=shoppingPersonalCatalog(lists.map(row=>({id:row.id,items:row.note?.shopping?.items??[]})),orbit??"search",orbit==="search"?searchQuery:"");
  const measuredText=shortcutText.scale===viewport.fontScale?shortcutText:initialShoppingLandingText(viewport.fontScale);
  const landingRows=shoppingLandingRows(viewport.width-insets.left-insets.right-24,measuredText);
  const shortcutLayout=orbitHome?{columns:2,searchLines:measuredText.search+35<=viewport.width-insets.left-insets.right-24?1:2,listLines:1}:shoppingShortcutLayout(Math.max(0,viewport.width-insets.left-insets.right-24-navigationWidth-8),measuredText);
  useEffect(()=>{measureNavigationObstacles();},[keyboard.visible,viewport.width,viewport.height,viewport.fontScale,handedness,screen,orbit,utility,editor?.id]);
  const orbital=shoppingOrbitLayout(viewport.width-insets.left-insets.right,viewport.fontScale,handedness),route=doc?shoppingRoute(doc):undefined;
  const displayTotal=(v:typeof totals)=>Object.entries(v.totals).map(([currency,value])=>money(value,currency)).join(" + ")||"0,00 €";
  const confirmRestore=()=>{
    if(!scope||!ready||!restoreId)return;
    const expected=identity,epoch=generation.current,noteId=restoreId,valid=()=>active(expected,epoch);
    Alert.alert("Restaurar COMPRAS","La lista está en la papelera. ¿Quieres recuperar esta misma lista y sus productos?",[
      {text:"Cancelar",style:"cancel"},
      {text:"RESTAURAR",onPress:()=>{setLoading(true);void restoreShoppingNote(scope,valid,noteId)
        .then(()=>{if(valid())setRetry(value=>value+1);})
        .catch(e=>{if(valid())captureShoppingError(e);})
        .finally(()=>{if(valid())setLoading(false);});}},
    ]);
  };
  const openRoute=(item?:ShoppingItem)=>{setUtilityItem(item||null);setUtility("route");};
  const go=()=>{assistantFromLists.current=false;if(presentCentralActions&&validView&&entry){voice.abort();Keyboard.dismiss();setCentralList(entry.id);return;}setAnswer("");setUtility("assistant");};
  async function refreshLists(){if(!scope||!ready)return;const expected=identity,epoch=generation.current,valid=()=>active(expected,epoch);try{const view=await shoppingListsView(scope,valid);if(valid()){setLists(view.lists);setRecovery(view.recovery);if(!view.recovery)setRecoveryOpen(false);}}catch(e){if(valid())captureShoppingError(e);}}
  async function openList(id:string){if(!scope)return;const expected=identity,epoch=generation.current,valid=()=>active(expected,epoch);try{const view=await openShoppingView(scope,valid,id);if(!valid())return;if(view.entry&&!view.recovery)await chooseShoppingList(scope,valid,id);if(!valid())return;setError("");setEntry(view.entry);setLists(view.lists);setRecovery(view.recovery);setUtility(view.entry?null:"lists");setScreen(view.entry?"list":"add");setRestoreId(view.unavailableListId);setEditor(null);}catch(e){if(valid())captureShoppingError(e);}}
  async function confirmRecovery(){
    if(!scope||!ready||!recovery||lock.current)return;
    const expected=identity,epoch=generation.current,valid=()=>active(expected,epoch),review=recovery,choices={...recoveryChoices};
    lock.current=true;setBusy(true);
    try{
      await recoverShoppingNotes(scope,valid,review,choices);if(!valid())return;setRecovery(null);setRecoveryOpen(false);
      const view=await openShoppingView(scope,valid,entry?.id||initialListId);if(!valid())return;
      setEntry(view.entry);setLists(view.lists);setRecovery(view.recovery);setRecoveryChoices({});setRecoveryOpen(false);setError("");setRestoreId(null);
    }catch(e){if(valid()){captureShoppingError(e);setRestoreId(e instanceof ShoppingNoteDeletedError?e.noteId:null);}}
    finally{lock.current=false;if(valid())setBusy(false);}
  }
  async function shareRecoveryCopies(){
    if(!scope||!ready)return;const expected=identity,epoch=generation.current,valid=()=>active(expected,epoch);
    try{const copies=await shoppingRecoveryCopies(scope,valid);if(!valid())return;
      if(!copies.length){setError("Todavía no hay copias de conflictos conservadas en este dispositivo.");return;}
      await Share.share({message:JSON.stringify(copies,null,2)});
    }catch(e){if(valid())setError((e as Error).message);}
  }
  async function shareList(){if(!doc)return;
    try{await Share.share({message:shoppingShareText(listTitle,doc)});}catch(e){captureShoppingError(e);}}
  async function newList(name:string){
    if(!scope||!ready||lock.current)return;
    const expected=identity,epoch=generation.current,valid=()=>active(expected,epoch);lock.current=true;setBusy(true);
    try{const row=await createShoppingList(scope,valid,name);if(!valid())return;currentEntry.current=row;setEntry(row);setListName("");setScreen("add");setOrbit(null);setUtility(null);setError("");setRestoreId(null);await refreshLists();}
    catch(e){if(valid())captureShoppingError(e);}finally{if(valid()){lock.current=false;setBusy(false);}}
  }
  async function renameList(){
    if(!scope||!entry||!ready||lock.current)return;
    const expected=identity,epoch=generation.current,valid=()=>active(expected,epoch);lock.current=true;setBusy(true);
    try{const row=await renameShoppingList(scope,valid,entry.id,listName);if(!valid())return;setEntry(row);setListName("");await refreshLists();}
    catch(e){if(valid())captureShoppingError(e);}finally{if(valid()){lock.current=false;setBusy(false);}}
  }
  async function removeList(){
    if(!scope||!entry||!ready||lock.current)return;
    const expected=identity,epoch=generation.current,valid=()=>active(expected,epoch);lock.current=true;setBusy(true);
    try{await deleteShoppingList(scope,valid,entry.id);if(!valid())return;const view=await openShoppingView(scope,valid);if(!valid())return;setLists(view.lists);setEntry(view.entry);setRecovery(view.recovery);setRestoreId(view.unavailableListId);setUtility(view.entry?null:"lists");setScreen(view.entry?"list":"add");}
    catch(e){if(valid())captureShoppingError(e);}finally{if(valid()){lock.current=false;setBusy(false);}}
  }
  if(!visible)return null;
  if(pickupOpen&&validView&&scope&&entry?.note?.shopping)return <GoScreenModal visible animationType="slide" onRequestClose={()=>pickupNavigation.current?.back()}>
    <ShoppingPickupFlow key={identity+entry.id} navigationRef={pickupNavigation} handedness={handedness} allowSyntheticPreview={__DEV__} getSource={()=>{const owner=latest.current.scope,row=currentEntry.current;if(!owner||!latest.current.ready||!latest.current.visible||!row?.note?.shopping||row.deleted||!noteInScope(row,owner))return null;return {userId:owner.userId,listId:row.id,items:row.note.shopping.items.filter(item=>item.selected)};}} onBack={()=>setPickupOpen(false)} onClose={navigateClose}/>
  </GoScreenModal>;
  return <GoScreenModal visible animationType="slide" onRequestClose={navigateBack}>
    <GestureHandlerRootView style={s.root}><View testID="shopping-layout-frame" ref={frameRef} collapsable={false} style={s.root} onLayout={measureNavigationObstacles}><KeyboardAvoidingView behavior={Platform.OS==="ios"?"padding":"height"} style={[s.root,{paddingTop:insets.top,paddingBottom:Math.max(8,insets.bottom),paddingHorizontal:Math.max(insets.left,insets.right)}]}>
      <GoAiLimitNotice visible={utility==="assistant"} appearance="light">
        {({ indicator, notice }) => <>
      <View ref={headerRef} collapsable={false} onLayout={measureNavigationObstacles} style={[s.header,listHome&&s.listHeader,orbitHome&&s.orbitHeader,!!editor&&{display:"none"}]}>
        {listHome?<><View testID="shopping-live-totals" accessibilityLiveRegion="polite" style={s.summaryRow}>
          <TouchableOpacity testID="shopping-store" accessibilityRole="button" accessibilityLabel={"Seleccionar supermercado: "+(doc.store||"Sin seleccionar")} style={s.storeCard} onPress={()=>{setStoreName(doc.store||"");setUtility("store");}}>
            <Feather name="shopping-cart" size={16} color="#0879ca"/><Text testID="shopping-store-title" numberOfLines={2} style={s.storeName}>{doc.store||"Supermercado"}</Text><Feather name="chevron-down" size={12} color="#224b7c"/>
          </TouchableOpacity>
          <View style={[s.totalCard,s.currentTotal]}><Text style={s.totalLabel}>Compra</Text><Text testID="shopping-picked-total" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={.7} style={s.totalAmount}>{displayTotal(pickedTotals)}</Text></View>
          <View testID="shopping-total-card" style={s.totalCard} accessibilityLabel={"Total previsto conocido. "+withoutPrice+" productos sin precio"}><Text testID="shopping-total-title" style={s.totalLabel}>TOTAL PREVISTO</Text><Text testID="shopping-estimate" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={.7} style={s.totalAmount}>{displayTotal(totals)}</Text><Text testID="shopping-total-products" style={s.totalUnknown}>{items.filter(i=>i.selected).length} productos</Text></View>
        </View><View testID="shopping-active-list" style={s.activeListBar}><GoPressable testID="shopping-conflict-open-list" disabled={!recovery} onPress={()=>setRecoveryOpen(true)} accessibilityRole={recovery?"button":undefined} accessibilityLabel={recovery?"Revisar cambios de la lista de compra":undefined}><Text numberOfLines={1} accessibilityRole="header" style={s.activeListName}>{listTitle}{recovery?" · Revisar cambios":""}</Text></GoPressable></View></>:orbitHome?<LinearGradient colors={["#ffffff","#e9f4ff","#cfe8ff"]} style={s.orbitBanner}><View style={s.bannerCart}><Feather name="shopping-cart" size={27} color="#fff"/></View><View style={{flex:1}}><Text testID="shopping-banner-title" accessibilityRole="header" accessibilityLabel="GO Compras" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={.75} style={s.bannerTitle}>{"GO Compras"}</Text><Text style={s.bannerSubtitle}>Añadir productos</Text><GoPressable testID="shopping-conflict-open-orbit" disabled={!recovery} onPress={()=>setRecoveryOpen(true)} accessibilityRole={recovery?"button":undefined} accessibilityLabel={recovery?"Revisar cambios de la lista de compra":undefined}><Text testID="shopping-orbit-active-list" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={.7} style={s.activeListIndicator}>{validView?"Lista activa: "+listTitle:"Sin lista activa"}{recovery?" · Revisar cambios":""}</Text></GoPressable></View><Text style={s.bannerArt}>🧺</Text></LinearGradient>
          :utility==="assistant"?<View style={{flexDirection:handedness==="left"?"row-reverse":"row",alignItems:"center"}}><Text accessibilityRole="header" style={[s.heading,s.compactHeading,{flex:1}]}>GO Compras</Text>{indicator}</View>
          :<Text accessibilityRole="header" style={[s.heading,utility==="lists"&&s.compactHeading]}>{editor?(editor.expectedRevision?"Editar producto":"Añadir producto"):next?"Habituales":legacy?"Incorporar nota":personalMode?personalTitles[personalMode]:utility==="assistant"?"GO Compras":utility==="lists"?"Mis listas":utility==="route"?"Ruta de compra":utility==="map"?"Mapa de la tienda":utility==="history"?"Compras realizadas":utility==="store"?"Supermercado":utility==="location"?"Ubicación manual":adding?"Elegir producto":"Compras"}</Text>}
      </View>
      {!ready||!scope?<Text style={s.message}>{accessMessage}</Text>:loading?<Text style={s.message}>Abriendo tu lista personal…</Text>:null}
      {!!error&&!personalMode&&<View style={s.message}><Text testID="shopping-error" accessibilityRole="alert" style={s.error}>{error}</Text>{!doc&&!recovery&&restoreId&&button("Restaurar mi lista",confirmRestore,"shopping-restore",true,loading)}{!doc&&!recovery&&restoreId&&button("Crear otra lista",()=>void newList("Compras"),"shopping-create-after-delete",false,loading)}{!doc&&!recovery&&lists.filter(row=>!row.deleted&&row.estado!=="rechazado").map(row=><React.Fragment key={row.id}>{button("Abrir «"+(row.note?.title||"Compras")+"»",()=>void openList(row.id),"shopping-recover-list-"+row.id)}</React.Fragment>)}{!doc&&!recovery&&button("Reintentar",()=>setRetry(v=>v+1),"shopping-retry",false,loading)}</View>}
      {doc&&<>
      <View testID="shopping-list-viewport" ref={listViewportRef} collapsable={false} onLayout={measureNavigationObstacles} style={[{flex:1,minHeight:0},(panel||adding)&&{display:"none"}]}>
        {listHome&&validView&&<GoPressable testID="shopping-pickup-open" accessibilityRole="button" accessibilityLabel="Encargar para recoger" busy={busy} disabled={busy||dragging} onPress={async()=>{if(keyboard.isActive())await keyboard.dismiss();setPickupOpen(true);}} style={[s.button,{marginHorizontal:12,marginBottom:8,minHeight:44}]}><Text style={[s.buttonText,{fontSize:15,textAlign:"center"}]}>ENCARGAR PARA RECOGER</Text></GoPressable>}
        <ShoppingReorderSurface enabled={!busy&&!panel&&!adding&&!keyboard.visible&&!loading} onDrop={reorder} onDragging={setDragging} scrollRef={scroll}
          initialOffset={shoppingPositions.get(identity)||0} onOffsetChange={offset=>shoppingPositions.set(identity,offset)}>
          {more&&<View style={s.details}>
            {!!recovery&&button("Revisar cambios",()=>setRecoveryOpen(true),"shopping-conflict-open")}
            <GoPressable testID="shopping-recovery-copies" accessibilityRole="button" disabled={busy} onPress={shareRecoveryCopies} style={s.button}><Text style={s.buttonText}>Compartir copias conservadas</Text></GoPressable>
            {doc.pendingEditor&&!editor&&button("Recuperar borrador",()=>{const draft=doc.pendingEditor;if(draft){setEditor(draft);draftRef.current=draft;setError("");}},"shopping-resume-draft")}
            <View style={s.row}>{([["pending","Pendientes"],["all","Todos"],["bought","Cogidos"]] as const).map(([key,label])=><React.Fragment key={key}>{button(label,()=>{if(!dragging)setFilter(key);},"shopping-filter-"+key,filter===key,dragging)}</React.Fragment>)}</View>
            {button("Habituales",()=>{setNext([]);setArrange(false);},"shopping-next")}
            {button("Compras realizadas",()=>{setRepeat(null);setUtility("history");},"shopping-history")}
            {button("Presupuesto y preferencias",()=>setUtility("preferences"),"shopping-preferences")}
            {button("Sugerencias de compra",()=>setUtility("suggestions"),"shopping-suggestions")}
            {button("Comparar mi compra",()=>setUtility("compare"),"shopping-compare")}
            {button(arrange?"Terminar orden":"Ordenar secciones",()=>setArrange(v=>!v),"shopping-arrange-categories",arrange,dragging)}
            {oldNotes.map((old,index)=><React.Fragment key={old.id}>{button("Revisar Compras antigua "+(index+1),()=>{setLegacy(old);setLegacySelected([]);},"shopping-legacy-"+index)}</React.Fragment>)}
          </View>}
          {(arrange?visibleShopping(doc,filter).map(g=>({...g,key:g.category})):groupedShopping(doc,filter)).filter(group=>arrange||group.items.length||doc.collapsed.includes(group.category)&&items.some(i=>i.category===group.category)).map(({category,items:visibleItems,key})=>{
            const definition=SHOPPING_CATEGORIES.find(c=>c[0]===category)!,collapsed=doc.collapsed.includes(category),showHeader=more||arrange||collapsed;
            const target={id:category,group:"categories",kind:"column" as const,label:definition[2]};
            return <View key={key} testID={"shopping-section-"+category} style={s.section}>
              {showHeader&&<ShoppingReorderRow target={target}><View style={s.row}>
                <TouchableOpacity testID={"shopping-collapse-"+category} accessibilityRole="button" accessibilityLabel={(collapsed?"Expandir ":"Contraer ")+definition[2]} accessibilityState={{expanded:!collapsed}} disabled={busy||dragging} style={{flex:1,minHeight:44,justifyContent:"center"}} onPress={()=>action({type:"collapse",category,value:!collapsed})}><Text style={s.sectionTitle}>{definition[2]} {collapsed?"+":"−"}</Text></TouchableOpacity>
                {arrange&&<ShoppingReorderHandle target={target}/>}</View></ShoppingReorderRow>}
              {!arrange&&visibleItems.map(({item})=>{const target={id:item.id,group:category,kind:"card" as const,label:item.name};return <ShoppingReorderRow key={item.id} target={target}><ShoppingProductRow contact={rowContact(item.id)} item={item} doc={doc} handedness={handedness} disabled={busy||dragging} onOperation={op=>operate(op,false)} ratingReadOnly={!!scope?.context.includes("BUSINESS")} onRating={()=>{setUtilityItem(item);setUtility("teso");}} onEdit={quantity=>startEditor(item,undefined,undefined,undefined,quantity)} onRemove={()=>Alert.alert("Retirar de esta lista",`¿Retirar «${item.name}»? El producto y sus precios se conservan.`,[{text:"Cancelar",style:"cancel"},{text:"RETIRAR",style:"destructive",onPress:()=>action({type:"select",id:item.id,value:false})}])} onRoute={()=>openRoute(item)} onLocation={()=>{setUtilityItem(item);setAisle(doc.locations?.find(l=>l.store===doc.store&&l.itemId===item.id)?.aisle||"");setUtility("location");}} dragHandle={filter==="all"?<ShoppingReorderHandle target={target}/>:undefined}/></ShoppingReorderRow>;})}
            </View>;
          })}
          {!items.length&&<Text style={s.hint}>Añade los productos que necesitas</Text>}
          {!!items.length&&!groupedShopping(doc,filter).some(g=>g.items.length)&&<Text style={s.hint}>No hay productos en esta vista.</Text>}
        </ShoppingReorderSurface>
      </View>
      {adding&&!panel&&<View testID="shopping-add-screen" ref={orbitViewportRef} collapsable={false} onLayout={measureNavigationObstacles} style={{flex:1,minHeight:0}}>
        {!!catalogMessage&&<Text testID="shopping-catalog-result" accessibilityLiveRegion="polite" style={s.text}>{catalogMessage}</Text>}
        {orbit?<ScrollView testID="shopping-products-scroll" keyboardShouldPersistTaps="never" contentContainerStyle={{paddingHorizontal:12,paddingTop:8,paddingBottom:16,gap:6}}>
          <Text testID="shopping-catalog-active-list" style={s.hint}>Lista: {listTitle}</Text>
          <Text testID="shopping-catalog-heading" accessibilityRole="header" style={s.sectionTitle}>{orbit==="search"?"Buscar producto":orbit==="favorites"?"FAVORITOS":orbit==="review"?"Productos por revisar":subgroup||SHOPPING_ENTRANCES.find(o=>o.id===orbit)?.label}</Text>
          {orbit==="favorites"&&favoriteItems.length>0&&<GoPressable testID="shopping-favorites-all" disabled={busy} onPress={()=>Alert.alert("Seleccionar favoritos","Prepara todos los favoritos para añadirlos con GUARDAR. Puedes ajustar sus cantidades.",[{text:"Cancelar",style:"cancel"},{text:"SELECCIONAR",onPress:()=>{const products=favoriteItems.filter(item=>!doc.items.some(i=>i.selected&&sameShoppingPresentation(i,item))).map(item=>({name:item.name,category:item.category,id:item.id,sourceListId:favoriteSource(item),quantity:1}));catalogSelectionRef.current=products;setCatalogSelection(products);}}])} style={s.button}><Text style={s.buttonText}>Seleccionar todos</Text></GoPressable>}
          {orbit==="search"&&<TextInput testID="shopping-product-search" accessibilityLabel="Buscar producto" value={searchQuery} onChangeText={setSearchQuery} style={s.input} placeholder="Escribe el producto" autoFocus/>}
          {orbit==="search"&&!!searchQuery.trim()&&items.filter(item=>shoppingName(item.name).includes(shoppingName(searchQuery))).map(item=><ShoppingCatalogChoice key={item.id} testID={"shopping-saved-"+item.id} name={item.name} art={shoppingProductArt(item.name).art} checked={item.selected||prepared(item.name,item.category,item.id)} disabled={busy||item.selected} status={item.selected?"En lista":prepared(item.name,item.category,item.id)?"Preparado":"Seleccionar"} {...quantityControl(item.name,item.category,item.id)} {...catalogFavorite({name:item.name,category:item.category,id:item.id})} onChoose={()=>chooseCatalog(item.name,item.category,item.id)}/>)}
          {orbit==="favorites"?favoriteItems.map(item=>{const current=doc.items.find(i=>sameShoppingPresentation(i,item)),sourceListId=favoriteSource(item);return <ShoppingCatalogChoice key={item.id} testID={"shopping-favorite-item-"+item.id} name={item.name} art={shoppingProductArt(item.name).art} checked={!!current?.selected||prepared(item.name,item.category,item.id)} disabled={busy} status={current?.selected?"En lista":prepared(item.name,item.category,item.id)?"Preparado":"Seleccionar"} {...quantityControl(item.name,item.category,item.id)} {...catalogFavorite({name:item.name,category:item.category,id:item.id,sourceListId},true)} onChoose={()=>current?.selected?startEditor(current):chooseCatalog(item.name,item.category,item.id,sourceListId)}/>;}):
            !subgroup&&orbit!=="search"?shoppingCatalogGroups(orbit).map((group,index)=><TouchableOpacity key={group.label+index} testID={"shopping-subgroup-"+index} accessibilityRole="button" accessibilityLabel={group.label} onPress={()=>setSubgroup(group.label)} style={s.catalogRow}><Feather name="folder" size={21} color="#2177bd"/><Text style={s.catalogName}>{group.label}</Text><Feather name="chevron-right" size={20} color="#527ca3"/></TouchableOpacity>):
            orbit==="search"&&!searchQuery.trim()?<Text style={s.hint}>Escribe el nombre para buscar en todas las categorías.</Text>:
            shoppingCatalogGroups(orbit,orbit==="search"?searchQuery:"").filter(group=>!subgroup||group.label===subgroup).map((group,index)=><View key={group.orbit+group.label+index} style={{gap:4}}>{shoppingName(group.label)!==shoppingName(subgroup||SHOPPING_ENTRANCES.find(o=>o.id===orbit)?.label||"")&&<Text testID={"shopping-catalog-group-heading-"+index} style={s.catalogGroup}>{group.label}</Text>}{group.products.map(name=>{const existing=shoppingCatalogItem(doc,group.category,name);return <ShoppingCatalogChoice key={name} testID={"shopping-catalog-"+group.orbit+"-"+name} name={name} art={shoppingProductArt(name).art} checked={!!existing?.selected||prepared(name,group.category,existing?.id)} disabled={busy||!!existing?.selected} status={existing?.selected?"En lista":prepared(name,group.category,existing?.id)?"Preparado":"Seleccionar"} {...quantityControl(name,group.category,existing?.id)} {...catalogFavorite({name,category:group.category,id:existing?.id})} onChoose={()=>chooseCatalog(name,group.category,existing?.id)}/>;})}</View>)}
          {orbit==="favorites"&&!favoriteItems.length&&<Text style={s.hint}>Aún no tienes favoritos. Márcalos desde cada producto.</Text>}
          {personalCatalog.map(({item,sourceListId})=><View key={item.id} testID={"shopping-custom-"+item.id} style={{gap:4}}>
            <ShoppingCatalogChoice testID={"shopping-custom-choice-"+item.id} name={[item.name,item.brand,item.format,item.variety].filter(Boolean).join(" · ")} art={shoppingProductArt(item.name).art} checked={!!doc.items.find(i=>i.id===item.id)?.selected||prepared(item.name,item.category,item.id)} disabled={busy||!!doc.items.find(i=>i.id===item.id)?.selected} status={doc.items.find(i=>i.id===item.id)?.selected?"En lista":prepared(item.name,item.category,item.id)?"Preparado":"Seleccionar"} {...quantityControl(item.name,item.category,item.id)} {...catalogFavorite({name:item.name,category:item.category,id:item.id,sourceListId},item.favorite)} onChoose={()=>chooseCatalog(item.name,item.category,item.id,sourceListId)}/>
            <View style={s.row}>{button("Editar",()=>startEditor(item,"",undefined,undefined,undefined,sourceListId,true),"shopping-custom-edit-"+item.id)}{button("Quitar del catálogo",()=>Alert.alert("Quitar del catálogo", "Se ocultará la definición del catálogo personal. Sus compras e historial se conservan.",[{text:"Cancelar",style:"cancel"},{text:"QUITAR",style:"destructive",onPress:()=>{void operate({type:"catalogVisibility",id:item.id,hidden:true},true,sourceListId).catch(()=>{});}}]),"shopping-custom-remove-"+item.id)}</View>
          </View>)}
          {orbit==="search"&&button("Productos por revisar",()=>{setOrbit("review");setSubgroup(null);},"shopping-catalog-review")}
          {SHOPPING_ENTRANCES.some(o=>o.id===orbit)&&button("OTRO",()=>startEditor(undefined,"",SHOPPING_ENTRANCES.find(o=>o.id===orbit)!.category,undefined,undefined,entry?.id,true),"shopping-new-product")}
          {orbit==="search"&&button("Producto personalizado",()=>startEditor(undefined,searchQuery,suggestShoppingCategory(searchQuery,doc),undefined,undefined,entry?.id,true),"shopping-new-product")}
        </ScrollView>:<LinearGradient colors={["#ffffff","#f4faff","#e7f4ff"]} style={{flex:1}}><ScrollView testID="shopping-orbit-scroll" contentContainerStyle={{flexGrow:1,justifyContent:"flex-end",alignItems:handedness==="left"?"flex-start":"flex-end",paddingHorizontal:12,paddingBottom:Math.max(8,navigationHeight+20-landingDockHeight)}}>
          <View testID="shopping-seven-orbits" ref={orbitRef} collapsable={false} onLayout={measureNavigationObstacles} style={{width:orbital.size,height:orbital.height}}>
            <View pointerEvents="none" style={[s.orbitRing,{left:orbital.centerX-orbital.radius,top:orbital.centerY-orbital.verticalRadius,width:orbital.radius*2,height:orbital.verticalRadius*2}]}/>
            {SHOPPING_ORBITS.map((o,index)=>{const typography=shoppingOrbitTypography(o.id,orbital.button,viewport.fontScale);return <ShoppingOrbitControl key={o.id} testID={"shopping-orbit-"+o.id} controlRef={node=>registerOrbitControl(o.id,node)} onLayout={measureNavigationObstacles} diameter={orbital.button} label={o.label} onPress={()=>{setSubgroup(null);setOrbit(o.id);}} style={[s.orbit,{left:orbital.points[index].x,top:orbital.points[index].y}]}><ShoppingOrbitContents id={o.id} art={o.art} layout={typography}/></ShoppingOrbitControl>;})}
            <ShoppingOrbitControl testID="shopping-go-orbit" controlRef={node=>registerOrbitControl("go",node)} onLayout={measureNavigationObstacles} diameter={orbital.center} fill="#f9cb55" stroke="#fff2ba" strokeWidth={5} label="Hablar o escribir a GO Compras" onPress={go} style={[s.goOrbit,{left:orbital.centerX-orbital.center/2,top:orbital.centerY-orbital.center/2}]}><GoAiIdentity testID="shopping-orbit-go-identity" size={orbital.center-8} activity={assistantActivity({voice:voice.status,busy,error:!!voice.error})}/></ShoppingOrbitControl>
            {([{id:"favorites",label:"FAVORITOS",art:"★",geometry:orbital.favorite},{id:"home",label:"OTROS (HOGAR)",art:"🏠",geometry:orbital.home}] as const).map(satellite=><ShoppingOrbitControl key={satellite.id} testID={"shopping-orbit-"+satellite.id} controlRef={node=>registerOrbitControl(satellite.id,node)} onLayout={measureNavigationObstacles} diameter={satellite.geometry.diameter} label={satellite.label} onPress={()=>{setSubgroup(null);setOrbit(satellite.id);}} style={[s.favoriteOrbit,{left:satellite.geometry.x,top:satellite.geometry.y}]}><Text accessible={false} allowFontScaling={false} style={{fontSize:satellite.geometry.diameter*.40,lineHeight:satellite.geometry.diameter*.45,...(satellite.id==="favorites"?{color:"#FFD600",textShadowColor:"#A66D00",textShadowOffset:{width:0,height:0},textShadowRadius:1}:{})}}>{satellite.art}</Text><Text accessible={false} numberOfLines={satellite.id==="home"?2:1} adjustsFontSizeToFit minimumFontScale={.65} maxFontSizeMultiplier={1.4} style={{fontSize:satellite.geometry.diameter*.13,lineHeight:satellite.geometry.diameter*.15,fontWeight:"800",textAlign:"center",color:"#15385b",width:satellite.geometry.diameter*.85}}>{satellite.id==="home"?"OTROS\n(HOGAR)":satellite.label}</Text></ShoppingOrbitControl>)}

          </View>

        </ScrollView></LinearGradient>}
        {creatingList&&<View testID="shopping-create-to-save" style={s.createToSave}>
          <Text accessibilityRole="header" style={s.sectionTitle}>Guardar en una nueva lista</Text>
          <TextInput testID="shopping-create-to-save-name" accessibilityLabel="Nombre de la nueva lista" value={catalogCreation.current?.name??newListTitle} editable={!busy&&!catalogCreation.current} onChangeText={setNewListTitle} style={[s.input,s.compactInput]} placeholder="Nombre de la lista" autoFocus returnKeyType="done" onSubmitEditing={()=>void saveCatalog(newListTitle)}/>
          <View style={[s.row,{flexDirection:handedness==="left"?"row-reverse":"row"}]}>
            <GoPressable testID="shopping-create-to-save-cancel" accessibilityRole="button" disabled={busy} onPress={()=>{setCreatingList(false);Keyboard.dismiss();}} style={[s.button,{flex:1}]}><Text style={s.buttonText}>Cancelar</Text></GoPressable>
            <GoPressable testID="shopping-create-to-save-confirm" accessibilityRole="button" busy={busy} disabled={!newListTitle.trim()&&!catalogCreation.current} onPress={()=>saveCatalog(newListTitle)} style={[s.button,s.chosen,{flex:1}]}><Text style={[s.buttonText,{color:"#fff"}]}>Crear y guardar</Text></GoPressable>
          </View>
        </View>}
      </View>}
      {editor&&<ScrollView ref={editScroll} testID="shopping-editor-scroll" keyboardShouldPersistTaps="never" keyboardDismissMode="interactive" style={{flex:1,minHeight:0}} contentContainerStyle={{padding:12,flexGrow:1,justifyContent:"flex-end"}}><View style={s.editorCard}>
        {field("name","Producto",{onChangeText:name=>change({name,...(editor.category==="other"&&!editor.customCatalog?{category:suggestShoppingCategory(name,doc)}:{})}),autoCapitalize:"sentences"})}
        {field("brand","Marca · opcional")}
        <View style={[s.row,{alignItems:"flex-end",flexWrap:"wrap",flexDirection:handedness==="left"?"row-reverse":"row"}]}>
          <View style={{flex:1,minWidth:116}}>{field("price","Precio por producto · opcional",{keyboardType:"decimal-pad",value:editor.pricePerPresentation?editor.price:"",placeholder:editorPrice?String(editorPrice.price).replace(".",","):"",onChangeText:price=>change({price,pricePerPresentation:true,store:doc.store||editor.store})})}</View>
          <View style={{flex:1,minWidth:156}}><View style={[s.row,{flexWrap:"nowrap"}]}>
            <TouchableOpacity testID="shopping-editor-minus" accessibilityRole="button" accessibilityLabel="Restar cantidad" onPress={()=>stepDraftQuantity(-1)} style={s.editorStep}><Feather name="minus" size={20} color="#0876ca"/></TouchableOpacity>
            <View style={{flex:1}}>{field("quantity","Cantidad",{keyboardType:"number-pad",selectTextOnFocus:true,onChangeText:quantity=>{if(/^\d*$/.test(quantity))change({quantity});else setError(SHOPPING_QUANTITY_ERROR);}})}</View>
            <TouchableOpacity testID="shopping-editor-plus" accessibilityRole="button" accessibilityLabel="Sumar cantidad" onPress={()=>stepDraftQuantity(1)} style={s.editorStep}><Feather name="plus" size={20} color="#0876ca"/></TouchableOpacity>
          </View></View>
        </View>
        <GoPressable testID="shopping-editor-details" onPress={()=>setEditorDetails(value=>!value)} style={s.button}><Text style={s.buttonText}>{editorDetails?"Ocultar detalles":"Más detalles · opcional"}</Text></GoPressable>
        {editorDetails&&<View style={{gap:10}}>
          {field("variety","Variedad · opcional")}{field("format","Formato · opcional")}
          <Text style={s.label}>Categoría</Text><View style={[s.row,{flexWrap:"wrap"}]}>{SHOPPING_CATEGORIES.map(([category,,label])=><GoPressable key={category} testID={"shopping-editor-category-"+category} onPress={()=>change({category})} style={[s.button,editor.category===category&&s.chosen]}><Text style={[s.buttonText,editor.category===category&&{color:"#fff"}]}>{label}</Text></GoPressable>)}</View>
          <Text style={s.label}>Envases o unidades</Text><View style={[s.row,{flexWrap:"wrap"}]}>{SHOPPING_UNITS.map(unit=><GoPressable key={unit} testID={"shopping-unit-"+unit} onPress={()=>change({unit})} style={[s.button,editor.unit===unit&&s.chosen]}><Text style={[s.buttonText,editor.unit===unit&&{color:"#fff"}]}>{unit}</Text></GoPressable>)}</View>
          <Text style={s.label}>Contenido de cada envase · opcional</Text><TextInput testID="shopping-measure-quantity" accessibilityLabel="Contenido de cada envase" value={editor.measureQuantity??editor.packageQuantity} keyboardType="decimal-pad" editable={!busy} onChangeText={value=>change({measureQuantity:value,measureUnit:editor.measureUnit??editor.packageUnit})} onFocus={event=>{if(event.target!==undefined)editScroll.current?.scrollResponderScrollNativeHandleToKeyboard(event.target,12,true);}} style={s.input}/>
          <View style={[s.row,{flexWrap:"wrap"}]}>{[...SHOPPING_DISPLAY_UNITS].sort((a,b)=>Number((doc.preferences?.measureSystem==="us")?!a.startsWith("US")&&!["oz","lb"].includes(a):a.startsWith("US")||["oz","lb"].includes(a))-Number((doc.preferences?.measureSystem==="us")?!b.startsWith("US")&&!["oz","lb"].includes(b):b.startsWith("US")||["oz","lb"].includes(b))).map(unit=><GoPressable key={unit} testID={"shopping-measure-unit-"+unit} onPress={()=>change({measureQuantity:editor.measureQuantity??editor.packageQuantity,measureUnit:unit})} style={[s.button,(editor.measureUnit??editor.packageUnit)===unit&&s.chosen]}><Text style={[s.buttonText,(editor.measureUnit??editor.packageUnit)===unit&&{color:"#fff"}]}>{unit}</Text></GoPressable>)}</View>
          {measurePreview&&<Text testID="shopping-measure-preview" style={s.hint}>{measurePreview}</Text>}
          {field("notes","Observaciones · opcional",{multiline:true})}
          {editorItem&&editorItem.prices.length>0&&<View style={{gap:7}}><Text style={s.label}>Precios anotados</Text>{editorItem.prices.map(price=><Text key={price.id} style={s.hint}>{money(price.price,price.currency)+" · "+price.store+" · "+price.observedOn+" · "+(price.origin==="user"?"Anotado por ti":price.origin==="business"?"Comercio declarado":price.origin==="estimate"?"Estimado":"Origen no verificado")}</Text>)}</View>}
        </View>}
        {originalQuantity&&<Text style={s.hint}>Antes: {originalQuantity}. Guarda para confirmar.</Text>}
        {editor.price&&!editor.pricePerPresentation&&<Text style={s.hint}>Precio anterior del borrador conservado. Escribe un precio nuevo si quieres sustituirlo.</Text>}
        {draftStatus.startsWith("Borrador pendiente")&&<>
          <Text testID="shopping-draft-status" accessibilityLiveRegion="polite" style={s.hint}>{draftStatus}</Text>
          {button("Reintentar guardar borrador",()=>writeDraft(editor),"shopping-retry-draft")}
        </>}
      </View></ScrollView>}
      {utility&&<View testID="shopping-utility-viewport" ref={utilityViewportRef} collapsable={false} onLayout={measureNavigationObstacles} style={{flex:1,minHeight:0}}>{notice}<ScrollView ref={utility==="lists"||utility==="assistant"||personalMode?editScroll:undefined} testID={"shopping-"+utility+"-scroll"} keyboardShouldPersistTaps="never" onScrollEndDrag={measureNavigationObstacles} onMomentumScrollEnd={measureNavigationObstacles} contentContainerStyle={utility==="lists"?[s.listsContent,{paddingLeft:handedness==="left"?12+listRail:12,paddingRight:handedness==="right"?12+listRail:12}]:utility==="assistant"?s.assistantContent:{padding:16,gap:12}}>
        {personalMode&&<ShoppingPersonalPanel key={personalMode+(utilityItem?.id||"")} mode={personalMode} doc={doc} sources={lists.filter(row=>!row.deleted&&row.estado!=="rechazado"&&row.note?.shopping).map(row=>({id:row.id,doc:row.note!.shopping!}))} context={scope?.context||""} item={utilityItem?doc.items.find(i=>i.id===utilityItem.id)||utilityItem:undefined} busy={busy} handedness={handedness} pendingFinish={pendingFinish.current.get(entry?.id||"")} onOperation={personalOperation} onProducts={products=>operate({type:"addCatalog",products})} onDone={()=>{setUtility(null);setUtilityItem(null);setMore(false);setScreen("list");}} onFieldFocus={event=>{if(event.target!==undefined)editScroll.current?.scrollResponderScrollNativeHandleToKeyboard(event.target,12,true);}}/>}
        {utility==="lists"&&<View testID="shopping-lists-content" ref={utilityContentRef} collapsable={false} onLayout={measureNavigationObstacles} style={{gap:6}}>
          <Text testID="shopping-lists-active" style={s.activeListIndicator}>{validView?"Lista activa: "+listTitle:"Sin lista activa"}</Text>
          {!!recovery&&button("Revisar cambios",()=>setRecoveryOpen(true),"shopping-conflict-open-lists")}
          {lists.map(list=><GoPressable key={list.id} testID={"shopping-list-select-"+list.id} accessibilityRole="button" accessibilityLabel={(list.note?.title||"Compras")+(list.deleted?", en papelera":authorizedAdmin&&list.note?.shopping?.favorite?", en Favoritos":"")} onPress={()=>list.deleted?Alert.alert("Restaurar lista",list.note?.title||"Compras",[{text:"Cancelar",style:"cancel"},{text:"RESTAURAR",onPress:()=>{if(!scope)return;void restoreShoppingNote(scope,()=>latest.current.visible&&latest.current.ready&&latest.current.identity===identity,list.id).then(async row=>{setEntry(row);setUtility(null);setScreen("list");await refreshLists();}).catch(captureShoppingError);}}]):openList(list.id)} style={[s.catalogRow,s.listChoice,s.listTab,{width:listMenuWidth,marginLeft:0}]}><Feather name={list.deleted?"trash-2":authorizedAdmin&&list.note?.shopping?.favorite?"star":"list"} size={20} color="#2177bd"/><Text style={[s.catalogName,s.listChoiceName]}>{list.note?.title||"Compras"}</Text><Text style={s.catalogStatus}>{list.deleted?"Restaurar":entry?.id===list.id?"Activa":"Abrir"}</Text></GoPressable>)}
          <View testID="shopping-lists-editor" onLayout={event=>setListMenuWidth(event.nativeEvent.layout.width)} style={s.listsEditor}>
            <TextInput testID="shopping-list-name" accessibilityLabel="Nombre de la lista" value={listName} onChangeText={setListName} onFocus={event=>{if(event.target!==undefined)editScroll.current?.scrollResponderScrollNativeHandleToKeyboard(event.target,12,true);}} style={[s.input,s.compactInput,{width:listMenuWidth,marginLeft:0,borderRadius:27}]} placeholder="Nombre de la lista"/>
            <ShoppingListOrbitMenu width={listMenuWidth} handedness={handedness} busy={busy} onGo={()=>{go();assistantFromLists.current=true;}} actions={[
              {id:"shopping-list-create",label:"Crear",icon:"plus",disabled:!listName.trim(),onPress:()=>newList(listName)},
                {id:"shopping-list",label:"Lista",icon:"list" as const,disabled:!validView,onPress:()=>leaveCatalog(()=>{setUtility(null);setScreen("list");setOrbit(null);setSubgroup(null);})},
              {id:"shopping-list-rename",label:"Renombrar",icon:"edit-2" as const,disabled:!validView||!listName.trim(),onPress:renameList},
                {id:"shopping-list-share",label:"Compartir",icon:"share-2" as const,disabled:!validView,onPress:shareList},
                {id:"shopping-list-delete",label:"Eliminar",icon:"trash-2" as const,disabled:!validView,destructive:true,onPress:()=>Alert.alert("Eliminar lista","La lista quedará en la papelera y podrá recuperarse.",[{text:"Cancelar",style:"cancel"},{text:"ELIMINAR",style:"destructive",onPress:removeList}])},
            ]}/>
          </View>
        </View>}
        {utility==="store"&&<>
          <TextInput testID="shopping-store-name" accessibilityLabel="Nombre del supermercado" value={storeName} onChangeText={setStoreName} style={s.input} placeholder="Nombre del supermercado"/>
          {button("Usar supermercado",()=>{void operate({type:"store",value:storeName}).then(()=>setUtility(null)).catch(()=>{});},"shopping-store-save",true)}
          {[...new Set(items.flatMap(i=>[i.preferredStore||"",...i.prices.map(p=>p.store)]).filter(Boolean))].map(name=><React.Fragment key={name}>{button(name,()=>{void operate({type:"store",value:name}).then(()=>setUtility(null)).catch(()=>{});},"shopping-store-option-"+name)}</React.Fragment>)}
        </>}
        {utility==="location"&&utilityItem&&<>
          <Text style={s.text}>{utilityItem.name} · {doc.store||"Selecciona primero un supermercado"}</Text>
          <TextInput testID="shopping-aisle" accessibilityLabel="Pasillo anotado por ti" value={aisle} onChangeText={setAisle} style={s.input} placeholder="Pasillo o referencia que conoces"/>
          {button("Guardar referencia",()=>{void operate({type:"location",id:utilityItem.id,aisle}).then(()=>setUtility(null)).catch(()=>{});},"shopping-location-save",true,!doc.store)}
        </>}
        {utility==="route"&&route&&<>
          <Text testID="shopping-route-status" style={s.hint}>Recorrido orientativo. No hay un plano interior ni posicionamiento disponible para esta tienda. Los pasillos anotados por ti sirven de referencia.</Text>
          {!!utilityItem&&<View style={s.details}><Text style={s.product}>{utilityItem.name}</Text><Text style={s.text}>{doc.locations?.find(l=>l.store===doc.store&&l.itemId===utilityItem.id)?.aisle||"Sin ubicación conocida. Consulta al personal de la tienda."}</Text></View>}
          {route.steps.map(({item,aisle},index)=><View key={item.id} style={[s.details,s.row]}><View style={{flex:1}}><Text style={s.text}>{index+1}. {item.name}</Text><Text style={s.hint}>{aisle||"Sin ubicación conocida"}{item.category==="frozen"?" · congelado":["dairy","meat","fish"].includes(item.category)?" · refrigerado":""}</Text></View>{checkButton("Cogido",item.bought,()=>action({type:"bought",id:item.id,value:true}),"shopping-route-bought-"+item.id)}</View>)}
          {!route.steps.length&&<Text style={s.text}>No quedan productos pendientes.</Text>}
          <Text style={s.hint}>{route.checkout?"Termina en caja: "+(route.checkout.aisle||"Caja del plano"):"Caja sin ubicación conocida."}</Text>
        </>}
        {utility==="map"&&<View style={s.details}><Text style={s.text}>No hay plano interior de {doc.store||"esta tienda"}. Puedes guardar pasillos conocidos desde cada producto y consultar la ruta orientativa.</Text>{button("Ver ruta",()=>setUtility("route"),"shopping-map-route")}</View>}
        {utility==="history"&&<>
          {!doc.purchases?.length&&<Text style={s.hint}>Aún no hay compras archivadas. La lista actual se guarda automáticamente.</Text>}
          {[...(doc.purchases||[])].reverse().map(p=><View key={p.id} style={s.details}>
            <Text style={s.label}>{p.date} · {p.store||"Sin supermercado"}</Text>
            <Text style={s.hint}>{"Subtotal estimado: "+displayTotal({totals:p.estimatedTotals||shoppingEstimate({...emptyShopping(),store:p.store||undefined,items:p.items}).totals,unknown:0})}</Text>
            {p.receipt&&<Text testID={"shopping-receipt-"+p.id} style={s.text}>{"Ticket declarado: "+money(p.receipt.amount,p.receipt.currency)}</Text>}
            {repeat?.purchaseId===p.id?<>{p.items.map(i=><React.Fragment key={i.id}>{checkButton(
              `${i.name} · ${decimal(i.quantity)} ${i.unit}`,repeat.ids.includes(i.id),
              ()=>setRepeat(current=>current?.purchaseId===p.id?{purchaseId:p.id,ids:current.ids.includes(i.id)?current.ids.filter(id=>id!==i.id):[...current.ids,i.id]}:current),
              "shopping-history-select-"+i.id)}</React.Fragment>)}
              {button("Añadir seleccionados a la lista",()=>{const expected=identity,epoch=generation.current;void operate({type:"repeatPurchase",purchaseId:p.id,ids:repeat.ids}).then(()=>{
                if(active(expected,epoch)){setRepeat(null);setUtility(null);setScreen("list");setFilter("pending");}
              }).catch(()=>{});},"shopping-history-add",true,!repeat.ids.length)}
            </>:<>{p.items.map(i=><Text key={i.id} style={s.text}>{i.name} · {i.brand} · {decimal(i.quantity)} {i.unit}</Text>)}
              {button("Elegir productos para repetir",()=>setRepeat({purchaseId:p.id,ids:[]}),"shopping-history-repeat-"+p.id)}
            </>}
          </View>)}
        </>}
        {utility==="assistant"&&<View testID="shopping-assistant-content" ref={utilityContentRef} collapsable={false} onLayout={measureNavigationObstacles} style={s.assistantForm}>
          <Text testID="shopping-assistant-question" accessibilityRole="header" style={s.assistantHeading}>¿Qué necesitas comprar?</Text><Text testID="shopping-assistant-example" style={s.assistantExample}>«Añade dos botellas de leche y seis huevos»</Text>
          <TextInput testID="shopping-command" accessibilityLabel="Orden para GO Compras" value={command} onChangeText={setCommand} onSubmitEditing={()=>void runCommand(command)} onFocus={event=>{if(event.target!==undefined)editScroll.current?.scrollResponderScrollNativeHandleToKeyboard(event.target,12,true);}} style={[s.input,s.compactInput]} placeholder="Añade 2 botellas de agua"/>
          <View testID="shopping-assistant-actions" style={s.assistantActions}><View style={s.listAction}>{button("Ejecutar",()=>runCommand(command),"shopping-command-send",true,!command.trim(),true)}</View>
          <TouchableOpacity testID="shopping-voice" accessibilityRole="button" accessibilityLabel={voice.status==="listening"?"Detener dictado":"Hablar con GO"} onPress={()=>{if(voice.status==="listening")void voice.stop();else{voiceIdentity.current=identity;void voice.start();}}} disabled={voice.status!=="idle"&&voice.status!=="listening"} style={s.voiceButton}><Feather name="mic" size={20} color="#fff"/><Text style={s.voiceText}>{voice.status==="listening"?"Detener dictado":voice.status==="idle"?"Hablar":"Preparando…"}</Text></TouchableOpacity></View>
          {!!voice.error&&<Text accessibilityRole="alert" style={s.error}>{voice.error}</Text>}
          {!!answer&&<Text testID="shopping-command-result" accessibilityLiveRegion="polite" style={s.text}>{answer}</Text>}
        </View>}
      </ScrollView></View>}
      {next&&<ScrollView testID="shopping-next-scroll" contentContainerStyle={{padding:16,gap:12}}><Text style={s.text}>Elige los productos habituales para repetir. Solo los elegidos volverán a PENDIENTE; se conservan todos los precios y secciones.</Text>
        {items.filter(i=>i.usual).map(i=><React.Fragment key={i.id}>{checkButton(i.name,next.includes(i.id),()=>setNext(ids=>ids?.includes(i.id)?ids.filter(id=>id!==i.id):[...(ids||[]),i.id]),"shopping-next-select-"+i.id)}</React.Fragment>)}
        {!items.some(i=>i.usual)&&<Text style={s.hint}>Marca «Producto habitual» al editar un producto para poder repetirlo.</Text>}
        {button("CONFIRMAR PRÓXIMA COMPRA",()=>Alert.alert("Preparar próxima compra",`Restablecer ${next.length} productos elegidos a PENDIENTE. El resto conserva su estado.`,[{text:"Cancelar",style:"cancel"},{text:"PREPARAR",onPress:()=>{void operate({type:"next",ids:next,confirmed:true}).then(()=>{setNext(null);setFilter("pending");}).catch(()=>{});}}]),"shopping-next-confirm",false,!next.length)}
      </ScrollView>}
      {legacy&&<ScrollView contentContainerStyle={{padding:16,gap:12}} testID="shopping-legacy-scroll"><Text style={s.text}>Revisa cada línea de la nota antigua. Se incorporará como nombre con cantidad 1. La nota de origen se conserva; los nombres ya existentes se omiten.</Text>
        {legacyShoppingCandidates(legacy.note?.content??legacy.detail??"").map((name,index)=><React.Fragment key={index}>{checkButton(name,legacySelected.includes(name),()=>setLegacySelected(values=>values.includes(name)?values.filter(v=>v!==name):[...values,name]),"shopping-legacy-select-"+index)}</React.Fragment>)}
        {button("INCORPORAR SELECCIONADOS",()=>Alert.alert("Incorporar productos","¿Incorporar los nombres seleccionados sin modificar la nota antigua? Revisa después sus cantidades y unidades.",[{text:"Cancelar",style:"cancel"},{text:"INCORPORAR",onPress:()=>{void operate({type:"importLegacy",sourceId:legacy.id,names:legacySelected,confirmed:true}).then(()=>setLegacy(null)).catch(()=>{});}}]),"shopping-legacy-confirm",false,!legacySelected.length)}
      </ScrollView>}
      </>}
      {listHome&&<ShoppingBudgetSummary doc={doc!}/>}
      {!!doc&&!listsHome&&<View testID="shopping-thumb-controls" onLayout={event=>{if(fullWidthDock){setLandingDockHeight(event.nativeEvent.layout.height);measureNavigationObstacles();}}} style={[s.footer,verticalNavigation&&!fullWidthDock&&{flexDirection:handedness==="left"?"row-reverse":"row",alignItems:"flex-end"}]}><View testID="shopping-dock-content" style={verticalNavigation&&!fullWidthDock?s.dockColumn:undefined}>
        {listHome&&(items.some(i=>i.selected&&i.bought)||pendingFinish.current.has(entry?.id||""))&&<GoPressable testID="shopping-finish" disabled={busy} onPress={()=>setUtility("finish")} style={[s.button,s.chosen]}><Text style={[s.buttonText,{color:"#fff"}]}>{!items.some(i=>i.selected&&i.bought)&&pendingFinish.current.has(entry?.id||"")?"COMPROBAR FINALIZACIÓN":"FINALIZAR COMPRA"}</Text></GoPressable>}
        <View testID="shopping-navigation-row" style={[s.dockNavigationRow,{flexDirection:handedness==="left"?"row-reverse":"row",minHeight:verticalNavigation?0:GO_NAVIGATION_SIZE}]}>
          {orbitHome&&!keyboard.visible&&<><View testID="shopping-shortcut-row" ref={shortcutsRef} collapsable={false} onLayout={event=>{setSearchRowHeight(event.nativeEvent.layout.height);measureNavigationObstacles();}} style={[s.dockTools,s.landingShortcutRow,shortcutLayout.columns===1&&s.shortcutColumn]}><TouchableOpacity testID="shopping-search-open" accessibilityRole="button" accessibilityLabel="Buscar producto" onPress={()=>{setSearchQuery("");setSubgroup(null);setOrbit("search");}} style={[s.searchEntrance,shortcutLayout.columns===1&&s.shortcutStackButton,s.landingIconAbove]}><Feather name="search" size={18} color="#316b9a"/><Text testID="shopping-search-label" numberOfLines={shortcutLayout.searchLines} adjustsFontSizeToFit={orbitHome} minimumFontScale={.85} style={s.searchEntranceText}>{shortcutLayout.searchLines===2?"Buscar\nproductos":"Buscar productos"}</Text></TouchableOpacity></View><View pointerEvents="none" testID="shopping-search-navigation-clearance" style={{width:navigationSize}}/></>}
          {listHome&&!keyboard.visible&&<View testID="shopping-secondary-navigation" ref={shortcutsRef} collapsable={false} onLayout={measureNavigationObstacles} style={s.dockTools}>
        {navButton("shopping-purchase","Compra","shopping-cart",()=>{setFilter("all");setMore(false);},true)}
        {navButton("shopping-route","Ruta","navigation",()=>openRoute())}
        {navButton("shopping-map","Mapa","map",()=>setUtility("map"))}
        {navButton("shopping-favorites","Favoritos","star",()=>{setScreen("add");setSubgroup(null);setOrbit("favorites");setMore(false);})}
        {navButton("shopping-more","Más","grid",()=>setMore(value=>!value),more)}
      </View>}
          {!verticalNavigation&&<View pointerEvents="none" testID="shopping-navigation-space" style={{width:navigationWidth,height:navigationHeight}}/>}
        </View>
        <View testID="shopping-primary-actions" ref={actionsRef} collapsable={false} onLayout={event=>{setActionsHeight(event.nativeEvent.layout.height);measureNavigationObstacles();}} style={[s.primaryActions,{flexDirection:orbitHome?"row":handedness==="left"?"row-reverse":"row"},primaryFullWidth&&s.landingPrimaryActions,orbitHome&&{paddingLeft:handedness==="left"?navigationSize+8:0,paddingRight:handedness==="right"?navigationSize+8:0}]}>
        {keyboard.visible?<TouchableOpacity testID="shopping-keyboard-done" accessibilityRole="button" accessibilityLabel="Listo, ocultar teclado"
          onPress={()=>void keyboard.dismiss()} style={[s.listTab,primaryFullWidth&&s.landingAction,primaryFullWidth&&landingRows.actionsIconAbove&&s.landingIconAbove]}><Feather name="check" size={21} color="#123e72"/><Text style={s.listTabText}>Listo</Text></TouchableOpacity>:orbitHome?<GoPressable testID="shopping-manage-lists" accessibilityRole="button" accessibilityLabel="Mis listas de compra" onPress={()=>{const open=()=>{setUtility("lists");void refreshLists();};if(!validView)open();else leaveCatalog(open);}} style={[s.listTab,s.landingAction,landingRows.actionsIconAbove&&s.landingIconAbove]}><Feather name="list" size={18} color="#316b9a"/><Text testID="shopping-lists-label" numberOfLines={2} adjustsFontSizeToFit={orbitHome} minimumFontScale={.85} style={s.listTabText}>Mis listas</Text></GoPressable>:!listsHome&&<TouchableOpacity testID="shopping-list" accessibilityRole="button" accessibilityLabel={listHome?"Listas guardadas":"Volver a la lista de compra"} disabled={busy||dragging} style={[s.listTab,primaryFullWidth&&s.landingAction,primaryFullWidth&&landingRows.actionsIconAbove&&s.landingIconAbove]}
          onPress={()=>leaveCatalog(()=>{if(editor&&(draftStatus==="Guardando borrador…"||draftStatus.startsWith("Borrador pendiente"))){setError("Espera a guardar el borrador antes de volver a la lista.");return;}voice.abort();if(editor)setError("");setEditor(null);draftRef.current=null;setUtility(null);setNext(null);setLegacy(null);if(listHome){setUtility("lists");void refreshLists();}else{if(!validView){setUtility("lists");void refreshLists();return;}setScreen("list");setOrbit(null);setSubgroup(null);}})}><Feather name="list" size={21} color="#123e72"/><Text numberOfLines={primaryFullWidth||listsHome?1:undefined} adjustsFontSizeToFit={orbitHome||listsHome} minimumFontScale={.7} style={[s.listTabText,listsHome&&s.fittedListLabel]}>{listHome?"Listas":"Lista"}</Text></TouchableOpacity>}
        {!keyboard.visible&&listHome&&<GoPressable testID="shopping-go" accessibilityRole="button" accessibilityLabel="Hablar o escribir a GO Compras" disabled={busy||dragging} onPress={go} style={[s.go,{backgroundColor:"transparent",borderWidth:0,shadowOpacity:0}]}><GoAiIdentity testID="shopping-dock-go-identity" size={64} activity={assistantActivity({voice:voice.status,busy,error:!!voice.error})}/></GoPressable>}
        {!keyboard.visible&&listHome&&<TouchableOpacity testID="shopping-add" accessibilityRole="button" accessibilityLabel="Volver a las categorías de productos" disabled={busy||dragging} style={[s.addTab,primaryFullWidth&&s.landingAction,primaryFullWidth&&landingRows.actionsIconAbove&&s.landingIconAbove]} onPress={()=>{setUtility(null);setNext(null);setLegacy(null);setScreen("add");setOrbit(null);setSubgroup(null);setSearchQuery("");setMore(false);}}><Feather name="plus" size={20} color="#fff"/><Text numberOfLines={primaryFullWidth?1:undefined} adjustsFontSizeToFit={orbitHome} minimumFontScale={.85} style={s.addTabText}>Añadir</Text></TouchableOpacity>}
        {orbitHome&&!keyboard.visible&&<GoPressable testID="shopping-list" accessibilityRole="button" accessibilityLabel="Abrir la lista de compra activa" disabled={busy||dragging} onPress={()=>{if(!validView){setUtility("lists");void refreshLists();return;}leaveCatalog(()=>{setScreen("list");setOrbit(null);setSubgroup(null);});}} style={[s.listTab,s.landingAction,landingRows.actionsIconAbove&&s.landingIconAbove]}><Feather name="list" size={21} color="#123e72"/><Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={.85} style={s.listTabText}>Lista</Text></GoPressable>}
        {adding&&!!orbit&&!panel&&<GoPressable testID="shopping-catalog-save" accessibilityRole="button" accessibilityLabel={"Guardar "+catalogSelection.length+" productos en "+(listTitle)} busy={busy} disabled={!catalogSelection.length} onPress={()=>saveCatalog()} style={[s.saveTab,(busy||!catalogSelection.length)&&{opacity:.45}]}><Text style={s.saveText}>GUARDAR {catalogSelection.length||""}</Text></GoPressable>}
        {!!editor&&<TouchableOpacity testID="shopping-save" accessibilityRole="button" accessibilityLabel="Guardar producto" disabled={busy} onPress={()=>void save()} style={s.saveTab}><Text style={s.saveText}>GUARDAR</Text></TouchableOpacity>}
        </View>
        </View>{verticalNavigation&&!fullWidthDock&&<View pointerEvents="none" testID="shopping-navigation-space" style={{width:navigationWidth,height:navigationHeight}}/>}
      </View>}
      {primaryFullWidth&&<View key={viewport.fontScale} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{position:"absolute",width:10000,opacity:0}}>
        {([['search','Buscar productos'],['lists','Mis listas'],['searchWord','productos'],['listWord','listas'],['actionList',orbitHome?'Mis listas':'Listas'],['actionAdd',orbitHome?'Lista':'Añadir']] as const).map(([key,label])=><Text key={key} testID={"shopping-label-measure-"+key} onTextLayout={event=>recordShortcutText(key,event.nativeEvent.lines[0]?.width)} style={key==="actionList"||key==="actionAdd"?s.listTabText:s.searchEntranceText}>{label}</Text>)}
      </View>}
    <GoNavigationFloating screenKey={"shopping-"+(editor?"editor":utility?utility:next?"next":legacy?"legacy":adding?(subgroup?"products-"+orbit+"-"+shoppingName(subgroup):orbit?"groups-"+orbit:"orbit"):"list")} width={navigationWidth} height={navigationHeight} allowUserOverlap={fullWidthDock&&!orbitHome} avoidRects={navigationObstacles} safeArea={false} handedness={handedness} keyboardResponsive keyboardVisible={keyboard.visible} protectedTop={insets.top+48} protectedBottom={Math.max(8,insets.bottom)+4} initialBottom={orbitHome?8:fullWidthDock?landingDockHeight+8:verticalNavigation?8:actionsHeight+8}><View testID="shopping-floating-buttons" style={{flexDirection:verticalNavigation?"column":handedness==="left"?"row-reverse":"row",gap:8}}>
      <GoCloseButton testID="shopping-back" level="panel" appearance="light" touchSize={56} preserveTouchSize={orbitHome} iconSize={orbitHome?26:30} cornerRadius={orbitHome?18:21} hitSlop={0} disabled={busy||dragging} keyboardVisible={keyboard.visible} onPress={navigateBack} accessibilityLabel={keyboard.visible?"Ocultar teclado":panel||arrange||!orbitHome?"Volver a COMPRAS":"Inicio de GO Compras"}/>
      <GoCloseButton testID="shopping-close" level="container" appearance="light" touchSize={orbitHome?56:64} preserveTouchSize={orbitHome} iconSize={orbitHome?26:30} cornerRadius={orbitHome?18:21} hitSlop={0} disabled={busy||dragging} onPress={navigateClose} accessibilityLabel="Cerrar Compras y volver al Landing"/>
    </View></GoNavigationFloating>
        </>}
      </GoAiLimitNotice>
    </KeyboardAvoidingView></View>
    </GestureHandlerRootView>
    {visible&&ready&&scope&&recoveryOpen&&recovery&&[...recovery.local,...recovery.remote.lists].every(row=>noteInScope(row,scope))&&<GoScreenModal visible animationType="slide" onRequestClose={()=>{if(!busy)setRecoveryOpen(false);}}>
      <View testID="shopping-conflict-review" style={[s.root,{paddingTop:insets.top,paddingBottom:Math.max(8,insets.bottom),paddingHorizontal:14}]}>
        <Text accessibilityRole="header" style={[s.heading,{paddingVertical:12}]}>Revisar cambios</Text>
        <Text style={s.hint}>Elige el dato que quieres conservar. Las dos copias completas siguen guardadas.</Text>
        {!!error&&<Text accessibilityRole="alert" style={s.error}>{error}</Text>}
        <ScrollView style={{flex:1,minHeight:0}} contentContainerStyle={{paddingVertical:12,gap:12}}>
          {recovery.conflicts.map((field,index)=><View key={field.id} testID={"shopping-conflict-field-"+index} style={s.details}>
            <Text style={s.sectionTitle}>{shoppingConflictLabel(recovery,field)}</Text>
            {(["local","remote"] as const).map(side=><GoPressable key={side} testID={"shopping-conflict-"+index+"-"+side} accessibilityRole="button" accessibilityState={{selected:recoveryChoices[field.id]===side}} disabled={busy||side==="remote"&&field.path.length===0&&field.remote===undefined} onPress={()=>setRecoveryChoices(old=>({...old,[field.id]:side}))} style={[s.button,recoveryChoices[field.id]===side&&s.chosen]}><Text style={[s.buttonText,recoveryChoices[field.id]===side&&{color:"#fff"}]}>{(side==="local"?"Este dispositivo: ":"Otro dispositivo: ")+shoppingRecoveryValue(field[side])}</Text></GoPressable>)}
          </View>)}
        </ScrollView>
        <View style={{gap:8,paddingTop:8,flexDirection:handedness==="left"?"row-reverse":"row"}}>
          <GoPressable testID="shopping-conflict-back" accessibilityRole="button" disabled={busy} onPress={()=>{setRecoveryOpen(false);setError("");}} style={[s.button,{flex:1}]}><Text style={s.buttonText}>Volver a Compras</Text></GoPressable>
          <GoPressable testID="shopping-conflict-apply" accessibilityRole="button" busy={busy} disabled={recovery.conflicts.some(field=>!recoveryChoices[field.id])} onPress={confirmRecovery} style={[s.button,{flex:1}]}><Text style={s.buttonText}>Confirmar cambios</Text></GoPressable>
        </View>
      </View>
    </GoScreenModal>}
    {visible&&ready&&centralList===entry?.id&&entry&&scope&&presentCentralActions?.(entry.id,()=>currentEntry.current,async command=>{
      const listId=entry.id,epoch=generation.current,expected=identity;
      const valid=()=>active(expected,epoch)&&currentEntry.current?.id===listId;
      const result=await runShoppingOperation(scope,valid,command,listId);
      if(valid()){currentEntry.current=result;setEntry(result);}
      return result;
    },()=>setCentralList(null))}
  </GoScreenModal>;
}
const s=StyleSheet.create({
  root:{flex:1,backgroundColor:"#f7fbff"},header:{paddingHorizontal:14,paddingTop:8,paddingBottom:8},listHeader:{paddingHorizontal:8,paddingTop:3,paddingBottom:3},orbitHeader:{paddingHorizontal:14,paddingTop:6,paddingBottom:4},heading:{fontSize:20,fontWeight:"700",color:"#172d51"},
  summaryRow:{flexDirection:"row",alignItems:"stretch",gap:5},activeListBar:{minHeight:44,alignItems:"center",justifyContent:"center",gap:2,paddingHorizontal:5},activeListName:{fontSize:18,fontWeight:"700",color:"#173a68",textAlign:"center"},savedLabel:{fontSize:11,color:"#587087"},storeCard:{flex:2,minWidth:0,minHeight:48,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:3,paddingHorizontal:5,borderRadius:15,borderWidth:1,borderColor:"#dce5f2",backgroundColor:"#fff",shadowColor:"#284568",shadowOpacity:.1,shadowRadius:5,shadowOffset:{width:0,height:2}},storeName:{flex:1,minWidth:0,fontSize:12,lineHeight:16,fontWeight:"600",color:"#153861"},
  totalCard:{flex:1,minWidth:0,minHeight:48,alignItems:"center",justifyContent:"center",gap:2,paddingHorizontal:5,paddingVertical:5,borderRadius:15,borderWidth:1,borderColor:"#e3e8f0",backgroundColor:"#f8fbff",shadowColor:"#284568",shadowOpacity:.06,shadowRadius:4,shadowOffset:{width:0,height:2}},currentTotal:{backgroundColor:"#ebf6ff",borderColor:"#d9ebfa"},totalLabel:{fontSize:11,fontWeight:"600",color:"#45617c",textAlign:"center",alignSelf:"stretch"},totalAmount:{fontSize:15,fontWeight:"800",color:"#17477a",textAlign:"center"},totalUnknown:{fontSize:9,color:"#617486",textAlign:"center"},
  activeListIndicator:{fontSize:12,color:"#45617c",fontWeight:"600"},
  fittedListLabel:{minWidth:0,maxWidth:"100%",flexShrink:1,textAlign:"center"},compactHeading:{fontSize:18},compactInput:{minHeight:44,fontSize:14,paddingHorizontal:10,paddingVertical:8},compactButton:{minHeight:44,paddingVertical:6,paddingHorizontal:10},compactButtonText:{fontSize:13},destructiveButton:{backgroundColor:"#fff2f2",borderColor:"#e6a8ad"},destructiveText:{color:"#b42332"},listChoice:{minHeight:44,paddingVertical:4},listChoiceName:{fontSize:14},
  landingShortcutRow:{flexWrap:"nowrap"},landingPrimaryActions:{flexWrap:"nowrap",alignSelf:"stretch",justifyContent:"space-between"},landingAction:{flex:1,flexShrink:1,minWidth:44,paddingHorizontal:8},landingIconAbove:{flexDirection:"column",paddingVertical:4},
  dockColumn:{flex:1,gap:8},shortcutColumn:{flexDirection:"column",alignItems:"stretch"},shortcutStackButton:{flexBasis:"auto",flexGrow:0,width:"100%"},
  createToSave:{gap:6,padding:12,backgroundColor:"#edf6ff",borderTopWidth:1,borderColor:"#cfdeeb"},
  listsEditor:{gap:6,paddingTop:4},thumbMenu:{gap:6,alignItems:"flex-start"},listAction:{flex:1,minWidth:120},
  listsContent:{padding:12,gap:6,flexGrow:1,justifyContent:"flex-end"},
  orbitBanner:{minHeight:77,borderRadius:24,borderWidth:1,borderColor:"#dbeafa",paddingHorizontal:16,flexDirection:"row",alignItems:"center",gap:12,shadowColor:"#3474b1",shadowOpacity:.13,shadowRadius:9,shadowOffset:{width:0,height:4}},bannerCart:{width:46,height:46,borderRadius:23,backgroundColor:"#087deb",alignItems:"center",justifyContent:"center",borderWidth:2,borderColor:"#acd8ff"},bannerTitle:{textAlign:"center",fontSize:25,fontWeight:"800",color:"#133361"},bannerSubtitle:{fontSize:17,fontWeight:"700",color:"#5da0d9"},bannerArt:{fontSize:35},
  hint:{fontSize:12,color:"#647c92",lineHeight:18},text:{fontSize:15,color:"#304c64",flexShrink:1},label:{fontSize:12,fontWeight:"600",color:"#607b91"},sectionTitle:{fontSize:14,fontWeight:"700",color:"#416d95",flexShrink:1},row:{flexDirection:"row",flexWrap:"wrap",alignItems:"center",gap:6},
  button:{minHeight:44,minWidth:44,paddingVertical:9,paddingHorizontal:11,borderWidth:1,borderColor:"#dce7f0",borderRadius:11,backgroundColor:"#fff",justifyContent:"center"},chosen:{backgroundColor:"#277ec1",borderColor:"#277ec1"},buttonText:{fontSize:13,fontWeight:"600",color:"#416b8d",textAlign:"center",flexShrink:1},checked:{backgroundColor:"#e5f0fa"},
  input:{minHeight:48,borderWidth:1,borderColor:"#cfdeeb",backgroundColor:"#fff",borderRadius:11,fontSize:16,color:"#29465e",padding:11},section:{gap:5},product:{fontSize:16,fontWeight:"600",color:"#2a4a64",flexShrink:1},details:{gap:8,padding:12,backgroundColor:"#f5f9fd",borderWidth:1,borderColor:"#e0eaf3",borderRadius:12},
  searchEntrance:{minHeight:44,minWidth:64,flexGrow:1,flexBasis:64,borderRadius:16,paddingHorizontal:6,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:5,backgroundColor:"#fff",borderWidth:1,borderColor:"#dceafa"},searchEntranceText:{fontSize:13,fontWeight:"600",color:"#316b9a",flexShrink:1},
  catalogRow:{minHeight:48,flexDirection:"row",alignItems:"center",gap:9,paddingHorizontal:11,paddingVertical:5,backgroundColor:"#fff",borderRadius:12,borderWidth:1,borderColor:"#dce7f2"},catalogIcon:{fontSize:23,width:31,textAlign:"center"},catalogName:{flex:1,minWidth:0,fontSize:15,fontWeight:"600",color:"#17365f"},catalogStatus:{fontSize:12,fontWeight:"700",color:"#1872b5"},catalogGroup:{fontSize:13,fontWeight:"700",color:"#436d91",paddingTop:9,paddingBottom:3},assistantContent:{padding:12,gap:8,flexGrow:1,justifyContent:"flex-end"},assistantForm:{gap:8},assistantHeading:{fontSize:16,fontWeight:"700",color:"#172d51"},assistantActions:{flexDirection:"row",flexWrap:"wrap",alignItems:"stretch",gap:8},assistantExample:{fontSize:13,lineHeight:18,fontWeight:"400",color:"#607b91"},voiceText:{fontSize:14,fontWeight:"700",color:"#fff",textAlign:"center",flexShrink:1},voiceButton:{flex:1,minWidth:120,minHeight:44,paddingHorizontal:10,paddingVertical:6,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:6,backgroundColor:"#087def",borderRadius:15},
  editorCard:{gap:10,padding:14,backgroundColor:"#fff",borderRadius:22,borderWidth:1,borderColor:"#dce7f2",shadowColor:"#264e76",shadowOpacity:.12,shadowRadius:10,shadowOffset:{width:0,height:4}},editorStep:{width:44,minHeight:48,borderRadius:11,borderWidth:1,borderColor:"#cfdeeb",backgroundColor:"#fff",alignItems:"center",justifyContent:"center",alignSelf:"flex-end"},
  favoriteOrbit:{position:"absolute",padding:0,gap:0,alignItems:"center",justifyContent:"center",borderWidth:2,borderColor:"#fff",backgroundColor:"#fff",shadowColor:"#2776b0",shadowOpacity:.22,shadowRadius:8,shadowOffset:{width:0,height:4}},
  orbitRing:{position:"absolute",borderRadius:400,borderWidth:3,borderColor:"#9fd3fa",backgroundColor:"transparent"},orbit:{position:"absolute",padding:4,borderWidth:2,borderColor:"#fff",backgroundColor:"#fff",gap:1,alignItems:"center",justifyContent:"center",shadowColor:"#2776b0",shadowOpacity:.22,shadowRadius:8,shadowOffset:{width:0,height:4}},orbitArtwork:{fontSize:31,lineHeight:39},orbitDots:{fontSize:29,fontWeight:"800",color:"#168beb"},orbitLabel:{fontSize:10,fontWeight:"700",textAlign:"center",color:"#17365f"},
  goOrbit:{position:"absolute",alignItems:"center",justifyContent:"center",backgroundColor:"#f9cb55",borderWidth:5,borderColor:"#fff2ba",shadowColor:"#2875b3",shadowOpacity:.3,shadowRadius:14,shadowOffset:{width:0,height:5}},goOrbitText:{fontSize:43,fontWeight:"900",color:"#123466",lineHeight:47},
  secondaryNav:{minHeight:68,flexDirection:"row",alignItems:"center",gap:5,paddingHorizontal:8,paddingVertical:4,backgroundColor:"#f7fbff"},navItem:{flexGrow:1,flexBasis:44,minWidth:44,minHeight:44,borderRadius:15,backgroundColor:"#fff",borderWidth:1,borderColor:"#e6eaf0",alignItems:"center",justifyContent:"center",gap:2,shadowColor:"#244c7b",shadowOpacity:.1,shadowRadius:5,shadowOffset:{width:0,height:3}},navSelected:{backgroundColor:"#0689ed",borderColor:"#43b1fb"},navText:{fontSize:11,fontWeight:"700",color:"#173a68"},
  footer:{paddingHorizontal:12,paddingBottom:4,gap:8,backgroundColor:"#f7fbff"},dockNavigationRow:{flexDirection:"row",alignItems:"flex-end",gap:8},dockTools:{flex:1,flexDirection:"row",flexWrap:"wrap",alignItems:"center",gap:5},primaryActions:{flexDirection:"row",flexWrap:"wrap",alignItems:"center",justifyContent:"flex-end",gap:7},listTab:{flexShrink:0,minWidth:44,minHeight:56,paddingHorizontal:12,paddingVertical:8,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:5,borderRadius:27,borderWidth:1,borderColor:"#dce4ef",backgroundColor:"#fff",shadowColor:"#244c7b",shadowOpacity:.1,shadowRadius:5,shadowOffset:{width:0,height:3}},listTabText:{fontSize:14,fontWeight:"700",color:"#173a68"},
  go:{width:68,height:68,borderRadius:34,alignItems:"center",justifyContent:"center",backgroundColor:"#0089ed",borderWidth:3,borderColor:"#b7eaff",shadowColor:"#1285c8",shadowOpacity:.28,shadowRadius:8,shadowOffset:{width:0,height:3}},goText:{color:"#fff",fontSize:22,fontWeight:"800"},addTab:{flexShrink:0,minWidth:44,minHeight:56,paddingHorizontal:12,paddingVertical:8,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:3,borderRadius:27,backgroundColor:"#087def",borderWidth:1,borderColor:"#57b6ff",shadowColor:"#1376c5",shadowOpacity:.18,shadowRadius:6,shadowOffset:{width:0,height:3}},addTabText:{fontSize:14,fontWeight:"700",color:"#fff"},saveTab:{flexShrink:0,minWidth:110,minHeight:56,paddingHorizontal:14,paddingVertical:8,borderRadius:22,alignItems:"center",justifyContent:"center",backgroundColor:"#0789e5",borderWidth:1,borderColor:"#54baff"},saveText:{fontSize:16,fontWeight:"800",color:"#fff"},
  error:{color:"#9e2929",fontSize:14},message:{padding:16,gap:8},smallAction:{minHeight:44,minWidth:44,flexDirection:"row",gap:6,alignItems:"center",justifyContent:"center"},
});
