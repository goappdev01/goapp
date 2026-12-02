import React, { useEffect, useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { fetchWithAuth, getAuthApiBase } from "@/lib/authSession";
import { GoPressable } from "@/components/ui/GoPressable";

const environments = { internal: "Interno", demo: "DEMO", production: "Producción" } as const;
const modules = { central: "GO IA Central", catalog: "Catálogo", booking: "Reservas", planner: "Planificación", transcription: "Transcripción" } as const;
const periods = { day: "Día", week: "Semana", month: "Mes", year: "Año" } as const;
type Environment = keyof typeof environments;
type Module = keyof typeof modules;
type Period = keyof typeof periods;
type Group = { requests: number; attempts: number; estimatedEur: number | null; unknownCost: number };
type Attempt = { request_id: string; attempt: number; user_id: string; module: Module; provider: string; model: string; actual_model: string|null; provider_request_id: string|null; started_at: string;
  outcome: string; input_tokens: number | null; output_tokens: number | null; cached_tokens: number | null; reasoning_tokens: number | null;
  audio_input_tokens: number | null; audio_output_tokens: number | null; audio_seconds: number | null;
  estimated_original: number | null; estimated_eur: number | null; currency: string | null; tariff_from: string | null; eur_rate: number | null;
  actual_original: number | null; actual_currency: string | null; actual_reference: string | null };
type Report = { retentionDays: number | null; recording: boolean;
  totals: Group & { users: number; inputTokens: number | null; outputTokens: number | null; unknownTokens: number; averageEurPerUser: number | null };
  estimates: MoneyGroup[]; reconciled: MoneyGroup[]; modules: (Group & { module: Module })[]; users: (Group & { user_id: string })[]; history: Attempt[] };
type MoneyGroup = { currency: string; amount: number; attempts: number };
type Filters = { environment: Environment; from: string; until: string; module: Module | ""; userId: string; offset: number };
type ConfigField = { key: string; label: string; numeric?: boolean };
const tariffFields: ConfigField[] = [
  { key: "provider", label: "Proveedor" }, { key: "model", label: "Modelo" }, { key: "effectiveFrom", label: "Vigente desde (AAAA-MM-DD UTC)" },
  { key: "currency", label: "Moneda original (ISO)" }, { key: "source", label: "Fuente oficial de la tarifa" },
  { key: "inputRate", label: "Entrada por millón de tokens", numeric: true }, { key: "outputRate", label: "Salida por millón de tokens", numeric: true },
  { key: "cachedRate", label: "Entrada en caché por millón", numeric: true }, { key: "secondRate", label: "Audio por segundo", numeric: true },
  { key: "eurRate", label: "Euros por unidad de moneda original", numeric: true }, { key: "fxSource", label: "Fuente y fecha del cambio" },
];
const reconciliationFields: ConfigField[] = [{key:"amount",label:"Importe conciliado",numeric:true},{key:"currency",label:"Moneda original (ISO)"},{key:"reference",label:"Referencia oficial"}];
const protectionFields: ConfigField[] = [
  {key:"subject",label:"Ámbito de la regla (global o UUID de usuario)"},
  {key:"suspendedUntil",label:"Reactivar el (AAAA-MM-DD UTC). Vacío para reactivar ahora"},
  {key:"windowSeconds",label:"Ventana de frecuencia (segundos)",numeric:true},
  {key:"maxWindowCalls",label:"Llamadas por ventana",numeric:true},
  {key:"maxConcurrent",label:"Llamadas simultáneas",numeric:true},
  {key:"dailyTokens",label:"Tokens máximos al día",numeric:true},
  {key:"dailyEur",label:"Presupuesto diario en euros",numeric:true},
  {key:"duplicateSeconds",label:"Ventana de repetición (segundos)",numeric:true},
  {key:"maxRepeated",label:"Repeticiones por ventana",numeric:true},
];
type Protection = {policies:{subject:string;limits:Record<string,number|null>;suspended_until:string|null}[];
  alerts:{day:string;user_id:string;reason:string;hits:number}[]; audit:{actor:string|null;changed_at:string;details:{subject:string}}[]};
const reasons: Record<string,string> = {suspended:"Suspensión",repetition:"Consultas repetidas",frequency:"Frecuencia",concurrency:"Concurrencia",
  tokens:"Tokens",budget:"Presupuesto",unknown_budget:"Presupuesto sin datos suficientes"};
const outcomes: Record<string, string> = { unknown: "Desconocido", success: "Correcto", incomplete: "Incompleto", provider_error: "Error del proveedor" };
const num = (value: number | null) => value === null ? "Desconocido" : value.toLocaleString("es-ES", { maximumFractionDigits: 8 });
const euros = (value: number | null) => value === null ? "Desconocido" : `${num(value)} €`;
const money = (value: number | null, currency: string | null) => value === null ? "Desconocido" : `${num(value)} ${currency ?? ""}`;
const day = (date: Date) => date.toISOString().slice(0, 10);
function periodDates(period: Period) {
  const from = new Date(); from.setUTCHours(0, 0, 0, 0);
  const until = new Date(from); until.setUTCDate(until.getUTCDate() + 1);
  if (period === "week") from.setUTCDate(from.getUTCDate() - (from.getUTCDay()+6)%7);
  if (period === "month" || period === "year") from.setUTCDate(1);
  if (period === "year") from.setUTCMonth(0);
  return { from: day(from), until: day(until) };
}

async function aiUsage<T>(userId: string, suffix: string, options: RequestInit = {}): Promise<T> {
  const response = await fetchWithAuth(getAuthApiBase() + "/supabase/admin/ai-usage" + suffix, options, true, userId);
  const data = await response.json();
  if (!response.ok) throw new Error(typeof data?.error === "string" ? data.error : "Consumo de IA no disponible.");
  return data;
}
function Button({label, onPress, selected = false, busy = false}: {label: string; onPress: () => void | Promise<void>; selected?: boolean; busy?: boolean}) {
  return <GoPressable accessibilityRole="button" accessibilityState={{selected}} busy={busy} onPress={onPress}
    style={[s.button, selected && s.selected]}><Text style={s.text}>{label}</Text></GoPressable>;
}
function Field({label,value,onChange,numeric}: {label: string;value: string;onChange: (value: string) => void;numeric?: boolean}) {
  return <View style={s.field}><Text style={s.sub}>{label}</Text><TextInput accessibilityLabel={label} value={value}
    keyboardType={numeric ? "decimal-pad" : "default"} autoCapitalize="none" onChangeText={onChange} style={s.input}/></View>;
}
function UsageForm({fields, submit, initial = {}}: {fields: ConfigField[];submit: (values: Record<string, string | number | null>) => Promise<void>;initial?: Record<string,string>}) {
  const [values,setValues] = useState(initial);
  const [error,setError] = useState("");
  async function save() {
    setError("");
    const entries = fields.map(({key,numeric}) => {
      const value = values[key]?.trim() ?? "";
      return [key, numeric ? value ? Number(value.replace(",", ".")) : null : value];
    });
    if(entries.some(([,value])=>typeof value==="number"&&!Number.isFinite(value))) {setError("Revisa los importes.");return;}
    try { await submit(Object.fromEntries(entries)); setValues({}); }
    catch (error) { setError(error instanceof Error ? error.message : "No se pudo guardar."); }
  }
  return <View style={s.card}>{fields.map(({key,label,numeric})=><Field key={key} label={label} numeric={numeric} value={values[key]??""}
    onChange={value=>setValues(old=>({...old,[key]:value}))}/>)}<Button label="Guardar" onPress={save}/>
    {!!error&&<Text accessibilityRole="alert" style={s.sub}>{error}</Text>}</View>;
}

function AiUsageDashboard({userId}: {userId: string}) {
  const [filters,setFilters] = useState<Filters>({environment:"internal",...periodDates("month"),userId:"",module:"",offset:0});
  const [period,setPeriod] = useState<Period | null>("month");
  const [from,setFrom] = useState(filters.from),[until,setUntil] = useState(filters.until),[user,setUser] = useState("");
  const [report,setReport] = useState<Report|null>(null),[busy,setBusy] = useState(true),[error,setError] = useState("");
  const [refresh,setRefresh] = useState(0),[details,setDetails] = useState<Attempt|null>(null);
  const [section,setSection] = useState<"retention"|"tariff"|"protection"|null>(null);
  const [tariffs,setTariffs] = useState<Record<string, string | number | null>[]|null>(null),[tariffError,setTariffError] = useState("");
  const [historyOpen,setHistoryOpen] = useState(false);
  const [protection,setProtection] = useState<Protection|null>(null),[protectionError,setProtectionError] = useState("");
  const [policy,setPolicy] = useState<Record<string,string>>({subject:"global"});
  useEffect(()=>{
    const controller = new AbortController(); let current = true;
    setBusy(true);setError("");setReport(null);
    const query=new URLSearchParams({environment:filters.environment,from:filters.from,until:filters.until,offset:String(filters.offset)});
    if(filters.userId)query.set("userId",filters.userId);
    if(filters.module)query.set("module",filters.module);
    void aiUsage<Report>(userId,"?"+query,{signal:controller.signal}).then(value=>{if(current)setReport(value);})
      .catch(e=>{if(current)setError(e.message);}).finally(()=>{if(current)setBusy(false);});
    return ()=>{current=false;controller.abort();};
  },[filters,userId,refresh]);
  function update(patch: Partial<Filters>) { setDetails(null); setFilters(old=>({...old,offset:0,...patch})); }
  function preset(value: Period) { const dates=periodDates(value);setPeriod(value);setFrom(dates.from);setUntil(dates.until);update(dates); }
  async function loadTariffs() {
    setTariffError("");
    try {setTariffs(await aiUsage(userId,"/tariffs"));} catch(e) {setTariffError(e instanceof Error ? e.message : "Tarifas no disponibles.");}
  }
  async function loadProtection() {
    setProtectionError("");
    try {setProtection(await aiUsage(userId,"/protection"));} catch(e) {setProtectionError(e instanceof Error ? e.message : "Protección no disponible.");}
  }
  async function change(operation: string, body: object) {
    await aiUsage(userId,"/"+operation,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
    setSection(null);setDetails(null);setRefresh(old=>old+1);
    if(operation==="tariff")await loadTariffs();
    if(operation==="demoPolicy")await loadProtection();
  }
  const total=report?.totals;
  return <View style={s.container} testID="admin-ai-usage">
    <Text style={s.title}>Consumo de IA</Text>
    <View style={s.row}>{Object.entries(environments).map(([key,label])=><Button key={key} label={label} selected={filters.environment===key}
      onPress={()=>update({environment:key as Environment})}/>)}</View>
    <View style={s.row}>{Object.entries(periods).map(([key,label])=><Button key={key} label={label} selected={period===key} onPress={()=>preset(key as Period)}/>)}</View>
    {busy&&<Text accessibilityLiveRegion="polite" style={s.sub}>Consultando consumo…</Text>}
    {!!error&&<View style={s.card}><Text accessibilityRole="alert" style={s.sub}>{error}</Text><Button label="Reintentar" onPress={()=>setRefresh(old=>old+1)}/></View>}
    {report&&total&&<>
      <View style={s.card}>
        <Text style={s.sub}>{filters.from} a {filters.until} (fin excluido, UTC)</Text>
        <Text style={s.text}>{num(total.requests)} consultas · {num(total.attempts)} llamadas · {num(total.users)} usuarios</Text>
        <Text style={s.text}>Tokens de entrada registrados {num(total.inputTokens)} · salida {num(total.outputTokens)}</Text>
        <Text style={s.text}>Coste estimado registrado {euros(total.estimatedEur)}</Text>
        <Text style={s.text}>Coste medio por usuario activo {euros(total.averageEurPerUser)}</Text>
        <Text style={s.sub}>{total.unknownCost} llamadas sin coste en euros · {total.unknownTokens} sin ambos recuentos de tokens</Text>
        {report.estimates.map(row=><Text key={row.currency} style={s.sub}>Estimación original {money(row.amount,row.currency)} · {row.attempts} llamadas</Text>)}
        <Text style={s.sub}>Facturación conciliada {report.reconciled.length ? report.reconciled.map(row=>money(row.amount,row.currency)+` (${row.attempts} llamadas)`).join(" · ") : "Sin datos oficiales"}</Text>
        {!total.attempts&&<Text style={s.sub}>Sin registros en el periodo.</Text>}
        {!report.recording&&<Text style={s.sub}>La captura de consumo está desactivada en este servidor.</Text>}
      </View>
      {!!report.modules.length&&<View style={s.card}><Text style={s.heading}>Por módulo</Text>{report.modules.map(row=><Button key={row.module}
        label={`${modules[row.module]} · ${row.requests} consultas · ${euros(row.estimatedEur)} · ${row.unknownCost} sin coste`}
        selected={filters.module===row.module} onPress={()=>update({module:filters.module===row.module?"":row.module})}/>)}</View>}
      {!!report.users.length&&<View style={s.card}><Text style={s.heading}>Usuarios por coste estimado registrado (hasta 100)</Text>{report.users.map(row=><Button key={row.user_id}
        label={`${row.user_id} · ${euros(row.estimatedEur)} · ${row.requests} consultas · ${row.unknownCost} sin coste`} selected={filters.userId===row.user_id}
        onPress={()=>{setUser(row.user_id);setHistoryOpen(true);update({userId:row.user_id});}}/>)}</View>}
    </>}
    <Button label={historyOpen?"Ocultar histórico":"Histórico y filtros"} selected={historyOpen} onPress={()=>setHistoryOpen(old=>!old)}/>
    {historyOpen&&<View style={s.card}>
      <Field label="Desde (AAAA-MM-DD)" value={from} onChange={setFrom}/><Field label="Hasta, excluida (AAAA-MM-DD)" value={until} onChange={setUntil}/>
      <Field label="Identificador de usuario" value={user} onChange={setUser}/>
      <View style={s.row}><Button label="Todos los módulos" selected={!filters.module} onPress={()=>update({module:""})}/>
        {Object.entries(modules).map(([key,label])=><Button key={key} label={label} selected={filters.module===key} onPress={()=>update({module:key as Module})}/>)}</View>
      <Button label="Aplicar filtros" busy={busy} onPress={()=>{setPeriod(null);update({from:from.trim(),until:until.trim(),userId:user.trim()});}}/>
      {report?.history.map(row=><Button key={`${row.request_id}-${row.attempt}`} label={`${new Date(row.started_at).toLocaleString("es-ES")} · ${modules[row.module]} · ${euros(row.estimated_eur)}`}
        onPress={()=>setDetails(row)} selected={details?.request_id===row.request_id&&details?.attempt===row.attempt}/>)}
      <View style={s.row}>{filters.offset>0&&<Button label="Anterior" onPress={()=>update({offset:Math.max(0,filters.offset-50)})}/>}
        {total&&filters.offset+50<total.attempts&&<Button label="Siguiente" onPress={()=>update({offset:filters.offset+50})}/>}</View>
      {details&&<View style={s.card}>
        <Text style={s.heading}>Detalle de llamada</Text><Text selectable style={s.text}>{details.user_id} · {details.request_id} ({details.attempt})</Text>
        <Text style={s.text}>{details.provider} · {details.actual_model??details.model} · {outcomes[details.outcome]}</Text>
        {details.provider_request_id&&<Text selectable style={s.sub}>Referencia del proveedor {details.provider_request_id}</Text>}
        <Text style={s.text}>Entrada {num(details.input_tokens)} · salida {num(details.output_tokens)}</Text>
        <Text style={s.sub}>Caché {num(details.cached_tokens)} · razonamiento {num(details.reasoning_tokens)} · audio {num(details.audio_seconds)} s</Text>
        <Text style={s.sub}>Tokens de audio de entrada {num(details.audio_input_tokens)} · salida {num(details.audio_output_tokens)}</Text>
        <Text style={s.text}>Estimación {money(details.estimated_original,details.currency)} · {euros(details.estimated_eur)}</Text>
        <Text style={s.sub}>Tarifa desde {details.tariff_from?.slice(0,10)??"Desconocida"} · tipo de cambio {num(details.eur_rate)}</Text>
        <Text style={s.text}>Conciliado {money(details.actual_original,details.actual_currency)} {details.actual_reference}</Text>
        <UsageForm key={`${details.request_id}-${details.attempt}`} fields={reconciliationFields}
          submit={body=>change("reconcile",{...body,environment:filters.environment,requestId:details.request_id,attempt:details.attempt})}/>
      </View>}
    </View>}
    <View style={s.row}>
      <Button label={`Retención${report?.retentionDays ? ` (${report.retentionDays} días)` : ""}`} selected={section==="retention"} onPress={()=>setSection(section==="retention"?null:"retention")}/>
      <Button label="Protección DEMO" selected={section==="protection"} onPress={async()=>{if(section==="protection"){setSection(null);return;}setSection("protection");await loadProtection();}}/>
      <Button label="Tarifas" selected={section==="tariff"} onPress={async()=>{if(section==="tariff"){setSection(null);return;}setSection("tariff");await loadTariffs();}}/>
    </View>
    {section==="protection"&&<View style={s.card}>
      {!!protectionError&&<Text accessibilityRole="alert" style={s.sub}>{protectionError}</Text>}
      <Text style={s.heading}>Límites y suspensiones DEMO</Text>
      <Text style={s.sub}>Los límites por usuario y globales se aplican juntos. Los campos vacíos dejan la regla sin ese límite.</Text>
      <Button label="Nueva regla" onPress={()=>setPolicy({subject:""})}/>
      {protection?.policies.map(row=><Button key={row.subject} label={`${row.subject} · ${row.suspended_until && Date.parse(row.suspended_until)>Date.now()?`En pausa hasta ${row.suspended_until.slice(0,10)}`:"Activa"}`}
        onPress={()=>setPolicy({subject:row.subject,suspendedUntil:row.suspended_until && Date.parse(row.suspended_until)>Date.now()?row.suspended_until.slice(0,10):"",
          ...Object.fromEntries(Object.entries(row.limits).map(([key,value])=>[key,value===null?"":String(value)]))})}/>) }
      <UsageForm key={JSON.stringify(policy)} fields={protectionFields} initial={policy} submit={body=>change("demoPolicy",body)}/>
      <Text style={s.heading}>Alertas DEMO</Text>
      {!protection?.alerts.length&&<Text style={s.sub}>Sin alertas registradas.</Text>}
      {protection?.alerts.map(row=><Text key={`${row.day}-${row.user_id}-${row.reason}`} style={s.sub}>{row.day} · {row.user_id} · {reasons[row.reason]} · {row.hits}</Text>)}
      {!!protection?.audit.length&&<Text style={s.heading}>Cambios de protección</Text>}
      {protection?.audit.map((row,index)=><Text key={`${row.changed_at}-${index}`} style={s.sub}>{new Date(row.changed_at).toLocaleString("es-ES")} · {row.details.subject} · {row.actor??"Cuenta eliminada"}</Text>)}
    </View>}
    {section==="retention"&&<UsageForm fields={[{key:"days",label:"Días de consulta. La purga física es una operación separada.",numeric:true}]} submit={body=>change("retention",body)}/>}
    {section==="tariff"&&<>
      {!!tariffError&&<Text accessibilityRole="alert" style={s.sub}>{tariffError}</Text>}
      {tariffs?.map(row=><Text key={`${row.provider}-${row.model}-${row.effective_from}`} style={s.sub}>
        {row.provider} · {row.model} · {String(row.effective_from).slice(0,10)} · {row.currency} · {row.source} · cambio {row.eur_rate??"desconocido"} {row.fx_source}
      </Text>)}
      <UsageForm fields={tariffFields} submit={body=>change("tariff",body)}/>
    </>}
  </View>;
}

const s=StyleSheet.create({
  container:{marginHorizontal:12,marginTop:16,padding:12,gap:10,backgroundColor:"#17211D",borderRadius:12},
  card:{padding:10,borderRadius:8,borderWidth:1,borderColor:"#41564B",gap:9},
  title:{fontSize:21,fontWeight:"700",color:"#FFFFFF"},heading:{fontSize:16,fontWeight:"700",color:"#FFFFFF"},
  text:{fontSize:14,color:"#FFFFFF",flexShrink:1},sub:{fontSize:13,color:"#C3D1C9",flexShrink:1},
  row:{flexDirection:"row",flexWrap:"wrap",gap:8},button:{minHeight:44,justifyContent:"center",padding:9,borderRadius:8,backgroundColor:"#283A31",borderWidth:1,borderColor:"#526C5D"},
  selected:{backgroundColor:"#285843",borderColor:"#94CEAF"},field:{gap:4},
  input:{minHeight:44,paddingHorizontal:9,borderWidth:1,borderColor:"#688375",borderRadius:7,color:"#FFFFFF"},
});


/** Do not mount reports/forms or query their SQL until the server confirms the authorized schema. */
export function AiUsageScreen({userId}: {userId: string}) {
  const [capability,setCapability] = useState<{userId: string; available?: boolean; error?: string} | null>(null);
  const [retry,setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    setCapability({userId});
    void aiUsage<{available: boolean}>(userId,"/capabilities",{signal:controller.signal})
      .then(value => { if(active) setCapability({userId,available:value.available === true}); })
      .catch(() => { if(active) setCapability({userId,error:"No se pudo comprobar la disponibilidad de este apartado."}); });
    return () => {active=false;controller.abort();};
  },[userId,retry]);
  if(capability?.userId === userId && capability.available === true) return <AiUsageDashboard userId={userId}/>;
  return <View style={s.card} testID="ai-usage-activation-pending">
    <Text style={s.heading}>Consumo de IA</Text>
    <Text accessibilityLiveRegion="polite" style={s.sub}>{capability?.userId !== userId || !capability.error && capability.available === undefined
      ? "Comprobando disponibilidad…"
      : capability.error || "La medición y los límites nuevos están pendientes de instalación autorizada. GO IA y las reservas existentes mantienen su funcionamiento."}</Text>
    {capability?.userId === userId && capability.error && <Button label="Reintentar" onPress={() => setRetry(value => value + 1)}/>}
  </View>;
}
