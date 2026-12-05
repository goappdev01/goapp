import React, { useEffect, useState } from "react";
import { Alert, Text, TouchableOpacity, View, type ViewInstance } from "react-native";
import { AgendaBoard, type GoEntry } from "@/components/AgendaOperativa";
import { GoCalendarViewSelector } from "@/components/ui/GoCalendarViewSelector";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLanguage } from "@/contexts/LanguageContext";
import type { DemoBookingRepository } from "@/data/demoBookingRepository";

/** Customer projection of the owner-local repository; never mounted with the personal agenda hooks. */
export function DemoCustomerCalendar({ repository, refreshError=false, focus, scrollToTodayToken, onPersonal, onGoToLanding, entries: suppliedEntries, onProposeChange, onDropBooking, onAcceptProposal, onRejectProposal, onOpenMessage,renderMessageScreen,onResolveEntry,canResolveEntry,handedness,dragEnabled,dragOverlayRef,toolsControl,viewMode,onViewModeChange,showHours=true,density="30min",calSizeKey,calDayNightMode }: {
  toolsControl?: React.ReactNode;
  viewMode?: "semana" | "mes_lineal" | "dia";
  onViewModeChange?: (view:"semana"|"mes_lineal"|"dia")=>void;
  showHours?: boolean;
  density?: React.ComponentProps<typeof AgendaBoard>["density"];
  calSizeKey?: React.ComponentProps<typeof AgendaBoard>["calSizeKey"];
  calDayNightMode?: React.ComponentProps<typeof AgendaBoard>["calDayNightMode"];
  dragEnabled?: boolean;
  dragOverlayRef?: React.RefObject<ViewInstance | null>;
  onOpenMessage?: (entry:GoEntry,returnTo?:()=>void)=>void;
  renderMessageScreen?: (entry:GoEntry)=>React.ReactNode;
  onResolveEntry?: (entry:GoEntry,status:"done"|"pending"|"discard",current?:()=>GoEntry|undefined)=>void;
  canResolveEntry?: (entry:GoEntry)=>boolean;
  handedness?: "left"|"right";
  repository: DemoBookingRepository;
  refreshError?: boolean;
  entries?: GoEntry[];
  onProposeChange?: (entry:GoEntry)=>void;
  onDropBooking?: (entry:GoEntry, destination:{dateISO:string;time:string})=>void;
  onAcceptProposal?: (id:string)=>void;
  onRejectProposal?: (id:string)=>void;
  focus?: { dateISO: string; timeHHMM: string; entryId: string; token: number };
  scrollToTodayToken?: number;
  onPersonal: () => void;
  onGoToLanding?: () => void;
}) {
  const { lang } = useLanguage();
  const insets = useSafeAreaInsets();
  const [entries, setEntries] = useState<GoEntry[]>(() => suppliedEntries ?? repository.getCustomerEntries());
  const [view, setView] = useState<"semana" | "mes_lineal" | "dia">("semana");
  const [month, setMonth] = useState(() => (focus?.dateISO ?? new Date().toISOString()).slice(0, 7));
  useEffect(() => {
    if (suppliedEntries !== undefined) return;
    let active = true;
    const refresh = () => { if (active) setEntries(repository.getCustomerEntries()); };
    refresh();
    const unsubscribe = repository.store.subscribe(refresh);
    return () => { active = false; unsubscribe(); };
  }, [repository, suppliedEntries === undefined]);
  useEffect(() => { if (focus) setMonth(focus.dateISO.slice(0, 7)); }, [focus?.token]);
  const cancel = async (id: string) => {
    const entry = repository.getCustomerEntries().find(value => value.id === id);
    if (!entry?.reservationId) return;
    try { await repository.cancelCustomerEntry(String(entry.reservationId), String(entry.businessId)); }
    catch { Alert.alert(lang === "en" ? "Could not cancel" : "No se pudo cancelar", lang === "en" ? "The reservation was not changed." : "La reserva no se ha modificado."); }
  };
  return <View style={{ flex: 1 }} testID="demo-customer-calendar">
    <View testID="customer-calendar-header" style={{paddingLeft:Math.max(16,insets.left+8)+(handedness==="left"&&toolsControl?52:0),paddingRight:Math.max(16,insets.right+8)+(handedness!=="left"&&toolsControl?52:0),paddingTop:insets.top+8,paddingBottom:8}}>
      <View style={{flexDirection:"row",flexWrap:"wrap",alignItems:"center",justifyContent:"space-between",minHeight:44}}>
        <GoCalendarViewSelector compact value={viewMode ?? view} onChange={onViewModeChange ?? setView} />
        <TouchableOpacity onPress={onPersonal} accessibilityRole="button" style={{padding:8,minHeight:44,justifyContent:"center"}}>
          <Text style={{color:"#ffffff",fontSize:12}}>{lang === "en" ? "Personal calendar" : "Calendario personal"}</Text>
        </TouchableOpacity>
      </View>
    </View>
    {toolsControl && <View testID="customer-calendar-tools-overlay" pointerEvents="box-none" style={{position:"absolute",top:insets.top+8,...(handedness==="left"?{left:Math.max(8,insets.left+8)}:{right:Math.max(8,insets.right+8)}),width:44,height:44,zIndex:20}}>{toolsControl}</View>}
    {refreshError && <Text testID="customer-calendar-refresh-warning" accessibilityRole="alert" style={{color:"#FFD36C",paddingHorizontal:16,paddingVertical:6,fontSize:12}}>{lang==="en"?"Reservations could not be refreshed. Saved reservations are shown.":"No se pudieron actualizar las reservas. Se muestran las guardadas."}</Text>}
    <AgendaBoard dragEnabled={dragEnabled} dragOverlayRef={dragOverlayRef} onDropBooking={onDropBooking} onGoToLanding={onGoToLanding} renderMessageScreen={renderMessageScreen} onOpenMessage={onOpenMessage} onResolveEntry={onResolveEntry} canResolveEntry={canResolveEntry} handedness={handedness} goLog={suppliedEntries ?? entries} embedded viewMode={viewMode ?? view} calViewMonth={month} showHours={showHours} density={density} calSizeKey={calSizeKey} calDayNightMode={calDayNightMode}
      selectedDateISO={focus?.dateISO} scrollToTodayToken={scrollToTodayToken} scrollToDateToken={focus} highlightEntryId={focus?.entryId}
      onChangeMonth={direction => { const [year, value] = month.split("-").map(Number); const date = new Date(year, value - 1 + direction, 1, 12); setMonth(String(date.getFullYear()) + "-" + String(date.getMonth() + 1).padStart(2, "0")); }}
      onDeleteItem={id=>Alert.alert("GO",lang==="en"?"Cancel this reservation?":"¿Cancelar esta reserva?",[{text:lang==="en"?"Back":"Volver",style:"cancel"},{text:lang==="en"?"Cancel reservation":"Cancelar reserva",style:"destructive",onPress:()=>void cancel(id)}])} onProposeItem={id=>{const entry=(suppliedEntries ?? entries).find(e=>e.id===id);if(entry)onProposeChange?.(entry);}}
      onAcceptProposal={onAcceptProposal} onRejectProposal={onRejectProposal} onProposeProposal={id=>{const entry=(suppliedEntries ?? entries).find(e=>e.id===id);if(entry)onProposeChange?.(entry);}} />
  </View>;
}
