import React, { useEffect, useState } from "react";
import { Keyboard, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { GoPressable } from "../ui/GoPressable";
import { demoMoney, parseDemoMoney } from "../espacios/commercialDemo";
import { emptyRealisticPriceComponents, type RealisticBookingDocument,
  type RealisticCadence, type RealisticPriceComponents, type RealisticTariff } from "../../data/realisticBookingContract";
import type { RealisticBookingStore } from "../../data/realisticBookingStore";

type Draft = { id: string; label: string; min: string; max: string; setup: string; monthly: string;
  annual: string; conditions: string; published: boolean } & Record<keyof RealisticPriceComponents,string>;
const blankDraft = (): Draft => ({ id:"",label:"",min:"",max:"",setup:"",monthly:"",annual:"",conditions:"",published:false,
  surfaceCentsPerM2:"",reconstructionCents:"",storageCents:"",maintenanceCents:"",updatesCents:"" });
const moneyText = (value: number | null): string => value === null ? "" : (value/100).toFixed(2).replace(".",",");
const componentLabels: Record<keyof RealisticPriceComponents,string> = {
  surfaceCentsPerM2:"Superficie · €/m²",reconstructionCents:"Reconstrucción · €",storageCents:"Almacenamiento · €",
  maintenanceCents:"Mantenimiento · €",updatesCents:"Actualizaciones · €",
};

export type RealisticContractSectionProps = {
  document: RealisticBookingDocument; store: Pick<RealisticBookingStore,"savePlan"|"load"|"confirmContract">; isAdmin?: boolean; mode?: "owner"|"admin";
  onError?: (message: string) => void; onChange?: (document: RealisticBookingDocument) => void;
};
/** Local DEV rehearsal only. Never activates payments, subscriptions or server module permissions. */
export function RealisticContractSection({document,store,isAdmin=false,mode="owner",onError,onChange}:RealisticContractSectionProps) {
  const [selectedId,setSelectedId]=useState("");
  const [area,setArea]=useState("");
  const [cadence,setCadence]=useState<RealisticCadence>("mensual");
  const [form,setForm]=useState<Draft|null>(null);
  const [error,setError]=useState("");
  const [message,setMessage]=useState("");
  const [saving,setSaving]=useState(false);
  useEffect(()=>{setSelectedId("");setArea("");setCadence("mensual");setForm(null);setError("");setMessage("");},[document.scope.ownerUserId,document.scope.businessId]);
  const selected=document.plans.find(p=>p.id===selectedId);
  const fail=(cause:unknown)=>{const text=cause instanceof Error?cause.message:"No se pudo guardar la prueba. Revisa la configuración.";setError(text);onError?.(text);};
  const run=async(operation:()=>Promise<RealisticBookingDocument>,success:string)=>{
    setError("");setMessage("");setSaving(true);
    try{const next=await operation();onChange?.(next);setMessage(success);}
    catch(cause){fail(cause);}
    finally{setSaving(false);}
  };
  const edit=(plan:RealisticTariff)=>{
    setForm({id:plan.id,label:plan.label,min:String(plan.minM2),max:plan.maxM2===null?"":String(plan.maxM2),
      setup:moneyText(plan.setupCents),monthly:moneyText(plan.monthlyCents),annual:moneyText(plan.annualCents),conditions:plan.conditions,published:plan.published,
      surfaceCentsPerM2:moneyText(plan.components.surfaceCentsPerM2),reconstructionCents:moneyText(plan.components.reconstructionCents),storageCents:moneyText(plan.components.storageCents),
      maintenanceCents:moneyText(plan.components.maintenanceCents),updatesCents:moneyText(plan.components.updatesCents)});
  };
  const savePlan=async()=>{
    if(!form)return;
    await run(async()=>{
      const cents=(value:string,label:string)=>{const result=parseDemoMoney(value);if(value.trim()&&result===null)throw new Error(`Revisa el importe de ${label}.`);return result;};
      const surface=(value:string)=>/^\d+(?:[.,]\d+)?$/.test(value.trim())?Number(value.replace(",",".")):NaN;
      const components=emptyRealisticPriceComponents();
      for(const key of Object.keys(components) as (keyof RealisticPriceComponents)[])components[key]=cents(form[key],componentLabels[key]);
      const plan:RealisticTariff={id:form.id||`dev-tariff-${Date.now().toString(36)}`,label:form.label.trim(),minM2:surface(form.min),maxM2:form.max.trim()?surface(form.max):null,
        setupCents:cents(form.setup,"pago inicial"),monthlyCents:cents(form.monthly,"cuota mensual"),annualCents:cents(form.annual,"cuota anual"),conditions:form.conditions.trim(),published:form.published,components};
      const next=await store.savePlan(plan,document.revision);setForm(null);Keyboard.dismiss();return next;
    },"Tarifa de prueba guardada. No se ha activado ningún cobro.");
  };
  const field=(key:keyof Omit<Draft,"published">,label:string,numeric=false)=>form&&<View key={key} style={[styles.field,numeric&&styles.numberField]}>
    <Text style={styles.label}>{label}</Text><TextInput accessibilityLabel={label} value={form[key]} onChangeText={value=>setForm(current=>current?{...current,[key]:value}:current)}
      keyboardType={numeric?"decimal-pad":"default"} style={styles.input} placeholder={numeric?"Sin definir":""} returnKeyType="done" onSubmitEditing={Keyboard.dismiss}/>
  </View>;
  return <View style={styles.section}>
    <Text style={styles.heading}>{mode==="admin"?"Tarifas · Modo realista 3D":"Servicio realista 3D"}</Text>
    <Text style={styles.help}>DEV · Sin cobros ni habilitación comercial real.</Text>
    {mode!=="admin"&&<>
    {document.contract&&<View style={styles.agreement}>
      <Text style={styles.label}>{document.contract.terms.planLabel} · {document.contract.areaM2} m² · {document.contract.cadence}</Text>
      <Text style={styles.help}>Inicial {demoMoney(document.contract.terms.setupCents)} · Cuota {demoMoney(document.contract.terms.recurringCents)} · Simulada</Text>
    </View>}
    <View style={styles.row}>{document.plans.filter(p=>p.published).map(plan=><GoPressable key={plan.id} accessibilityRole="button" accessibilityState={{selected:plan.id===selectedId}}
      disabled={saving} onPress={()=>{setSelectedId(plan.id);setMessage("");}} style={[styles.choice,plan.id===selectedId&&styles.selected]}><Text style={styles.buttonText}>{plan.label}</Text></GoPressable>)}</View>
    {document.plans.every(p=>!p.published)&&<Text style={styles.help}>ADMIN debe configurar una modalidad de prueba. No hay tarifas predefinidas.</Text>}
    {selected&&<>
      <View style={styles.row}><View style={[styles.field,styles.numberField]}><Text style={styles.label}>Superficie · m²</Text><TextInput accessibilityLabel="Superficie de prueba en metros cuadrados" value={area} onChangeText={setArea} keyboardType="decimal-pad" style={styles.input} placeholder="m²"/></View>
        <View style={styles.row}>{(["mensual","anual"] as const).map(value=><GoPressable key={value} accessibilityRole="button" accessibilityState={{selected:value===cadence}}
          disabled={saving} onPress={()=>setCadence(value)} style={[styles.choice,value===cadence&&styles.selected]}><Text style={styles.buttonText}>{value==="mensual"?"Mensual":"Anual"}</Text></GoPressable>)}</View></View>
      <Text style={styles.help}>Inicial {demoMoney(selected.setupCents)} · {cadence==="mensual"?"Mes":"Año"} {demoMoney(cadence==="mensual"?selected.monthlyCents:selected.annualCents)}</Text>
      {!!selected.conditions&&<Text style={styles.help}>{selected.conditions}</Text>}
      <GoPressable accessibilityRole="button" busy={saving} onPress={()=>run(()=>store.confirmContract({planId:selected.id,areaM2:/^\d+(?:[.,]\d+)?$/.test(area.trim())?Number(area.replace(",",".")):NaN,cadence},document.revision),"Contratación simulada confirmada. No se ha realizado ningún cargo.")} style={styles.primary}>
        <Text style={styles.primaryText}>Confirmar prueba sin cargo</Text></GoPressable>
    </>}
    </>}
    {isAdmin&&mode==="admin"&&<>
      <View style={styles.row}>{document.plans.map(plan=><GoPressable key={plan.id} onPress={()=>setSelectedId(plan.id)} style={[styles.choice,plan.id===selectedId&&styles.selected]}><Text style={styles.buttonText}>{plan.label}</Text></GoPressable>)}</View>
      <View style={styles.row}><GoPressable accessibilityRole="button" disabled={saving} onPress={()=>setForm(form?null:blankDraft())} style={styles.choice}><Text style={styles.buttonText}>{form?"Cerrar tarifas":"Configurar tarifas DEV"}</Text></GoPressable>
        {!!selected&&<GoPressable accessibilityRole="button" disabled={saving} onPress={()=>edit(selected)} style={styles.choice}><Text style={styles.buttonText}>Editar modalidad</Text></GoPressable>}</View>
      {form&&<View style={styles.form}>
        {field("label","Modalidad")}
        <View style={styles.row}>{field("min","Desde m²",true)}{field("max","Hasta m² · opcional",true)}</View>
        <View style={styles.row}>{field("setup","Inicial · €",true)}{field("monthly","Mensual · €",true)}{field("annual","Anual · €",true)}</View>
        <Text style={styles.label}>Desglose informativo</Text><Text style={styles.help}>Importes incluidos en los totales acordados. No se suman automáticamente.</Text>
        <View style={styles.row}>{(Object.keys(componentLabels) as (keyof RealisticPriceComponents)[]).map(key=>field(key,componentLabels[key],true))}</View>
        {field("conditions","Condiciones de prueba")}
        <View style={styles.row}><Text style={styles.label}>Disponible en esta prueba</Text><Switch accessibilityLabel="Modalidad disponible en prueba" value={form.published} onValueChange={published=>setForm(current=>current?{...current,published}:current)} disabled={saving}/></View>
        <View style={styles.row}><GoPressable accessibilityRole="button" busy={saving} onPress={savePlan} style={styles.primary}><Text style={styles.primaryText}>Guardar tarifa de prueba</Text></GoPressable>
          <GoPressable accessibilityRole="button" disabled={saving} onPress={()=>{setForm(null);Keyboard.dismiss();}} style={styles.choice}><Text style={styles.buttonText}>Cancelar</Text></GoPressable></View>
      </View>}
    </>}
    {false&&<GoPressable accessibilityRole="button" onPress={Keyboard.dismiss} style={styles.keyboard}><Text style={styles.buttonText}>Ocultar teclado</Text></GoPressable>}
    {!!error&&<View accessibilityRole="alert"><Text style={styles.error}>{error}</Text><GoPressable busy={saving} onPress={()=>run(()=>store.load(),"Configuración actualizada. Revisa los datos antes de guardar.")} style={styles.choice}><Text style={styles.buttonText}>Actualizar configuración</Text></GoPressable></View>}
    {!!message&&<Text accessibilityLiveRegion="polite" style={styles.success}>{message}</Text>}
  </View>;
}
const styles=StyleSheet.create({
  section:{gap:10,padding:14,borderRadius:18,backgroundColor:"#fff",borderColor:"#d6e5f2",borderWidth:1},
  heading:{fontSize:18,fontWeight:"800",color:"#15334c"},help:{fontSize:13,lineHeight:19,color:"#526779"},label:{fontSize:13,fontWeight:"700",color:"#244158"},
  row:{flexDirection:"row",flexWrap:"wrap",alignItems:"center",gap:8},field:{gap:5,flexGrow:1,minWidth:120},numberField:{flexBasis:120,flexGrow:1,maxWidth:210},
  input:{minHeight:46,borderWidth:1,borderColor:"#b7cbdc",borderRadius:10,paddingHorizontal:11,paddingVertical:9,fontSize:15,color:"#15334c",backgroundColor:"#fff"},
  choice:{minHeight:44,justifyContent:"center",borderWidth:1,borderColor:"#b7cbdc",borderRadius:12,paddingHorizontal:12,paddingVertical:10,backgroundColor:"#f4f8fc"},
  selected:{backgroundColor:"#e1f1ff",borderColor:"#1682db"},buttonText:{fontSize:14,fontWeight:"700",color:"#204a6d"},
  primary:{minHeight:46,justifyContent:"center",alignItems:"center",backgroundColor:"#087deb",borderRadius:12,paddingHorizontal:14,paddingVertical:12},primaryText:{fontSize:14,fontWeight:"800",color:"#fff"},
  form:{gap:10,paddingTop:8},agreement:{borderLeftWidth:3,borderLeftColor:"#c29c22",padding:10,gap:5,backgroundColor:"#fffaf0",borderRadius:8},
  keyboard:{alignSelf:"flex-end",paddingHorizontal:10,paddingVertical:10,minHeight:44},error:{fontSize:14,lineHeight:20,color:"#a42f39",marginBottom:8},success:{fontSize:13,lineHeight:19,color:"#24704c"},
});
export default RealisticContractSection;
