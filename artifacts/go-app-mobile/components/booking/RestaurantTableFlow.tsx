import React, { useContext, useEffect, useRef, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { useSharedValue } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { visualSurfaceLayout } from "@workspace/api-zod";
import { useLanguage } from "@/contexts/LanguageContext";
import { useAdminAccess } from "@/contexts/GoAdminAccessContext";
import { GoPressable } from "@/components/ui/GoPressable";
import { GoCloseButton } from "@/components/ui/GoCloseButton";
import { GoNavigationFloating } from "@/components/ui/GoNavigationFloating";
import { GoNavigationHand } from "@/components/ui/GoNavigationHand";
import { GoNoteDatePicker } from "@/components/notes/GoNoteDatePicker";
import { createRestaurantTableBooking, type Booking, type Business } from "@/data/booking";
import { businessWallTime } from "@/data/bookingTimeline";
import { getRestaurantTables, type RestaurantTable, type RestaurantTableAvailability } from "@/data/restaurantTables";
import { FloorElementView } from "./PlanoEmpresaScreen";
import { RestaurantMenuEstimate } from "./RestaurantMenuEstimate";
import type { RestaurantMenuEstimate as MenuEstimate } from "@/data/restaurantMenu";
import { onSessionChanged } from "@/lib/sessionEvents";

/** A read-only view of the existing floor, never a second floor editor/store. */
export function RestaurantTablePlan({tables, selectedId, onSelect}: {tables: RestaurantTable[]; selectedId?: string; onSelect:(table:RestaurantTable)=>void}) {
  const {width} = useWindowDimensions();
  const usable = tables.filter(table => [table.x,table.y,table.width,table.height].every(Number.isFinite) && table.width>0 && table.height>0);
  const minX=Math.min(0,...usable.map(table=>table.x)),minY=Math.min(0,...usable.map(table=>table.y));
  const w=Math.max(280,...usable.map(table=>table.x+table.width-minX+16));
  const h=Math.max(220,...usable.map(table=>table.y+table.height-minY+16));
  const viewWidth=Math.min(w,Math.max(1,width-32));
  const layout=visualSurfaceLayout(viewWidth,h*viewWidth/w,w/h);
  const scale=layout.width/w,canvasScale=useSharedValue(scale),maxW=useSharedValue(w),maxH=useSharedValue(h);
  useEffect(()=>{canvasScale.value=scale;maxW.value=w;maxH.value=h;},[scale,w,h]);
  return <GestureHandlerRootView testID="restaurant-table-plan" style={{height:h*scale,width:w*scale,alignSelf:"center"}}>
    <View style={{width:w,height:h,transform:[{scale}],transformOrigin:"top left"}}>
      {usable.map(table=><FloorElementView key={table.id} el={{...table,x:table.x-minX,y:table.y-minY,
        reservable:true,status:table.available?"disponible":"bloqueado"}} selected={selectedId===table.id} isEditorMode={false}
        canvasScale={canvasScale} canvasMaxW={maxW} canvasMaxH={maxH}
        onSelect={()=>{if(table.available)onSelect(table);}} onDoubleTap={()=>{}} onDragEnd={()=>{}} onResizeEnd={()=>{}} businessIcon="🍽️"/>)}
    </View>
  </GestureHandlerRootView>;
}

export function RestaurantTableFlow({business,onBack,onClose}: {business:Business;onBack:()=>void;onClose:()=>void}) {
  const {lang}=useLanguage(),admin=useAdminAccess(),hand=useContext(GoNavigationHand),insets=useSafeAreaInsets();
  const label=(es:string,en:string)=>lang==="en"?en:es;
  const [party,setParty]=useState(""),[date,setDate]=useState(()=>businessWallTime(new Date().toISOString(),business.timezone??"UTC").slice(0,10));
  const [stage,setStage]=useState<"criteria"|"slots"|"tables"|"menu"|"review"|"saved">("criteria");
  const [menuAvailable,setMenuAvailable]=useState(false);
  const [menuEstimate,setMenuEstimate]=useState<MenuEstimate|null>(null);
  const [availability,setAvailability]=useState<RestaurantTableAvailability|null>(null),[startsAt,setStartsAt]=useState("");
  const [table,setTable]=useState<RestaurantTable|null>(null),[saved,setSaved]=useState<Booking|null>(null);
  const [error,setError]=useState(""),[busy,setBusy]=useState(false);
  const generation=useRef(0),mounted=useRef(true),writing=useRef(false),requestKey=useRef<string|null>(null);
  const count=Number(party),valid=Number.isInteger(count)&&count>=1&&count<=40&&/^\d{4}-\d{2}-\d{2}$/.test(date);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;generation.current++;};},[]);
  useEffect(()=>onSessionChanged(()=>{generation.current++;setAvailability(null);setTable(null);setMenuAvailable(false);setMenuEstimate(null);setSaved(null);setBusy(false);requestKey.current=null;setStage("criteria");}),[]);
  useEffect(()=>{generation.current++;setAvailability(null);setTable(null);setMenuAvailable(false);setMenuEstimate(null);setStartsAt("");requestKey.current=null;setStage("criteria");},[business.id,party,date]);
  async function load(start?:string){
    if(busy||!valid||!admin.allowed||admin.checking)return;
    const revision=++generation.current;setBusy(true);setError("");
    try {const result=await getRestaurantTables(business.id,date,count,start);
      if(!mounted.current||generation.current!==revision)return;
      setAvailability(result);setTable(null);setMenuAvailable(false);setMenuEstimate(null);requestKey.current=null;
      if(start){setStartsAt(start);setStage("tables");}else setStage("slots");
    }catch(cause){if(mounted.current&&generation.current===revision)setError(cause instanceof Error?cause.message:label("No se pudo consultar la disponibilidad.","Availability could not be checked."));}
    finally{if(mounted.current&&generation.current===revision)setBusy(false);}
  }
  async function confirm(){
    if(writing.current||!table?.plan||!table.available||!admin.allowed||admin.checking)return;
    writing.current=true;setBusy(true);setError("");
    const revision=generation.current;
    const key=requestKey.current??=`table_${Date.now().toString(36)}_${Math.random().toString(36).slice(2)}_${Math.random().toString(36).slice(2)}`;
    try {const result=await createRestaurantTableBooking({businessId:business.id,partySize:count,tableId:table.id,
      startsAt,requestKey:key,expectedPlan:table.plan});
      if(mounted.current&&generation.current===revision){setSaved(result);setStage("saved");}
    }catch(cause){if(mounted.current&&generation.current===revision)setError(cause instanceof Error?cause.message:label("No se pudo confirmar. Puedes reintentar con la misma referencia.","Confirmation failed. Retry with the same reference."));}
    finally{writing.current=false;if(mounted.current&&generation.current===revision)setBusy(false);}
  }
  function back(){if(busy)return;setError("");
    if(stage==="criteria"||stage==="saved")onBack();else if(stage==="review")setStage(menuAvailable?"menu":"tables");
    else if(stage==="menu")setStage("tables");
    else if(stage==="tables"){setTable(null);setStage("slots");}else setStage("criteria");}
  const format=(instant:string)=>new Intl.DateTimeFormat(lang==="en"?"en-GB":"es-ES",{timeZone:availability?.timezone??business.timezone??"UTC",hour:"2-digit",minute:"2-digit",timeZoneName:"shortOffset"}).format(new Date(instant));
  return <View style={[s.root,{paddingTop:insets.top+8,paddingBottom:insets.bottom}]} testID="restaurant-table-flow">
    <Text style={s.title}>{business.name}</Text>
    {/* Only a personal estimate. Sending/storing dishes awaits the reviewed
        atomic contract; neither the estimate nor an order enters table writes. */}
    {stage==="menu"&&admin.allowed&&!admin.checking?<RestaurantMenuEstimate businessId={business.id}
      estimateEnabled initialEstimate={menuEstimate} onMenuLoaded={setMenuAvailable}
      onSkipEmptyMenu={()=>{setMenuAvailable(false);setMenuEstimate(null);setStage("review");}}
      onContinue={estimate=>{setMenuEstimate(estimate);setStage("review");}}/>
    :<ScrollView contentContainerStyle={{padding:16,flexGrow:1,justifyContent:"flex-end",gap:12}} keyboardShouldPersistTaps="handled">
      {!admin.allowed||admin.checking?<Text accessibilityRole="alert" style={s.text}>{label("Acceso de prueba reservado a ADMIN autorizado.","This pilot requires authorized ADMIN access.")}</Text>:<>
        {stage==="criteria"&&<>
          <Text style={s.text}>{label("Comensales","Diners")}</Text>
          <TextInput testID="table-party" accessibilityLabel={label("Número de comensales","Number of diners")} editable={!busy} value={party} onChangeText={setParty} keyboardType="number-pad" style={s.input}/>
          <Text style={s.text}>{label("Fecha","Date")}</Text>
          <GoNoteDatePicker value={date} onChange={setDate} disabled={busy}/>
        </>}
        {stage==="slots"&&<>
          <Text style={s.text}>{date} · {count} {label("comensales · Elige hora","diners · Choose a time")}</Text>
          <View style={s.wrap}>{availability?.slots.map(slot=><GoPressable key={slot.startsAt} testID={"table-slot-"+slot.startsAt}
            onPress={()=>load(slot.startsAt)} busy={busy} style={s.chip}><Text style={s.text}>{format(slot.startsAt)}</Text></GoPressable>)}</View>
          {!availability?.slots.length&&<Text style={s.text}>{label("No hay mesas disponibles. Prueba otra fecha.","No tables available. Try another date.")}</Text>}
        </>}
        {stage==="tables"&&availability&&<>
          <Text style={s.text}>{date} · {format(startsAt)} · {count} {label("comensales","diners")}</Text>
          <Text style={s.text}>{label("Elige una mesa disponible en el plano.","Choose an available table on the floor plan.")}</Text>
          <RestaurantTablePlan tables={availability.tables} selectedId={table?.id} onSelect={next=>{setTable(next);setMenuEstimate(null);requestKey.current=null;setError("");}}/>
          {/* Accessible alternative for very large/custom floors, same selection. */}
          {availability.tables.map(item=><GoPressable key={item.id} testID={"table-choice-"+item.id} disabled={!item.available}
            onPress={()=>{setTable(item);setMenuEstimate(null);requestKey.current=null;setError("");}} accessibilityState={{selected:table?.id===item.id}}
            style={[s.chip,{marginRight:hand==="right"?68:0,marginLeft:hand==="left"?68:0},table?.id===item.id&&{borderColor:"#ffb000",borderWidth:3},!item.available&&{opacity:.5}]}>
            <Text style={s.text}>{item.label||item.number||item.id} · {item.capacity} · {item.zone} · {item.available?label("Disponible","Available"):label("No disponible","Unavailable")}</Text>
          </GoPressable>)}
        </>}
        {stage==="review"&&table?.plan&&<View style={s.card}>
          <Text style={s.text}>{count} {label("comensales","diners")} · {table.label||table.id}</Text>
          <Text style={s.text}>{date} · {format(startsAt)} – {format(table.plan.endsAt)}</Text>
          {table.plan.latestDeparture&&<Text style={s.text}>{label("Salida máxima","Latest departure")}: {format(table.plan.latestDeparture)}</Text>}
          {table.plan.approvalRequired&&<Text style={s.text}>{label("Requiere aceptación del restaurante.","Restaurant approval is required.")}</Text>}
          {menuEstimate&&<View testID="table-menu-estimate" style={{gap:6}}>
            {menuEstimate.quote.lines.map(line=><Text key={line.itemId} style={s.text}>{line.name} · {new Intl.NumberFormat(lang==="en"?"en-GB":"es-ES",{style:"currency",currency:menuEstimate.quote.currency}).format(line.charge)}</Text>)}
            <Text style={s.text}>{label("Presupuesto estimado","Estimated budget")}: {new Intl.NumberFormat(lang==="en"?"en-GB":"es-ES",{style:"currency",currency:menuEstimate.quote.currency}).format(menuEstimate.quote.totalPrice)}</Text>
            <Text style={s.text}>{label("Solo orientativo; no se enviará al restaurante.","For guidance only; it will not be sent to the restaurant.")}</Text>
          </View>}
          <Text style={s.text}>{label("Reserva solo de mesa. Los platos no se encargan ni se cobran.","Table booking only. Dishes are not ordered or charged.")}</Text>
        </View>}
        {stage==="saved"&&saved&&<View style={s.card}>
          <Text accessibilityRole="alert" style={s.text}>{saved.serverStatus==="CONFIRMED"?label("Reserva confirmada","Booking confirmed"):label("Pendiente de confirmación","Pending confirmation")}</Text>
          <Text selectable style={s.text}>{saved.id}</Text>
          <Text style={s.text}>{label("Disponible en Mis reservas y en la agenda del restaurante.","Available in My bookings and the restaurant calendar.")}</Text>
        </View>}
      </>}
      {!!error&&<Text testID="table-error" accessibilityRole="alert" style={[s.text,{color:"#ffb8ac"}]}>{error}</Text>}
      {busy&&<ActivityIndicator accessibilityLabel={label("Comprobando","Checking")} color="#ffb000"/>}
    </ScrollView>}
    {admin.allowed&&!admin.checking&&stage!=="menu"&&<View style={[s.footer,{paddingLeft:hand==="left"?82:12,paddingRight:hand==="right"?82:12}]}>
      <GoPressable testID="table-primary" disabled={busy||stage==="criteria"&&!valid||stage==="tables"&&!table} busy={busy}
        onPress={()=>stage==="criteria"?load():stage==="review"?confirm():stage==="tables"?setStage("menu"):stage==="slots"?load():onBack()}
        style={s.primary}><Text style={s.primaryText}>{stage==="review"?label("Confirmar reserva","Confirm booking"):stage==="tables"?label("Revisar","Review"):stage==="saved"?label("Volver","Back"):stage==="slots"?label("Actualizar horas","Refresh times"):label("Ver horas disponibles","See available times")}</Text></GoPressable>
    </View>}
    <GoNavigationFloating screenKey="booking" buttonKey="navigation" vertical width={64} height={136}>
      <GoCloseButton testID="table-back" level="panel" accessibilityLabel={label("Atrás","Back")} disabled={busy} onPress={back}/>
      <GoCloseButton testID="table-close" level="container" accessibilityLabel={label("Cerrar","Close")} disabled={writing.current} onPress={onClose}/>
    </GoNavigationFloating>
  </View>;
}
const s=StyleSheet.create({root:{flex:1,backgroundColor:"#101c2c"},title:{color:"#fff",fontSize:21,fontWeight:"700",textAlign:"center",paddingHorizontal:18},text:{color:"#fff",fontSize:17},input:{backgroundColor:"#fff",color:"#000",borderRadius:10,padding:12,minHeight:48},wrap:{flexDirection:"row",flexWrap:"wrap",gap:10},chip:{padding:12,borderRadius:12,borderWidth:1,borderColor:"#6f829b",minHeight:48},card:{padding:16,gap:12,borderColor:"#ffb000",borderWidth:1,borderRadius:14},footer:{paddingVertical:8},primary:{backgroundColor:"#e87518",borderRadius:22,padding:14,minHeight:50},primaryText:{color:"#fff",fontSize:18,fontWeight:"700",textAlign:"center"}});
