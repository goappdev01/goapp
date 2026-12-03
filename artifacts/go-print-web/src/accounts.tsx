import { useEffect, useRef, useState, type FormEvent } from "react";
import { printAccountRegistrationSchema, printEnrollmentSchema } from "@workspace/api-zod/go-print";
import { ApiError, request, json, setPersonalOrderIdentity, businessPath } from "./api";
import { createStaffRequestCoordinator } from "./staff";
import { FloatingNavigation } from "./floating-navigation";
import { useSurfaceViewport } from "./staff-mobile";
import { dateLabel, money, statusLabel } from "./i18n";
import type { Lang, PrintStatus } from "./types";
import { PrivateOrderQr, OrderAccessActions } from "./order-access";

const base = "/api/go-print/accounts";
type Account = { id: string; email: string };
type Session = { access_token: string; refresh_token: string };
type Capabilities = { accounts: boolean; registration: boolean; recovery: boolean };
export function accountCapabilities(value: unknown): Capabilities {
  const data = value && typeof value === "object" ? value as Record<string, unknown> : {};
  const accounts = data.accounts === true;
  return { accounts, registration: accounts && data.registration === true, recovery: accounts && data.recovery === true };
}
type Business = { id: string; name: string; verified: boolean };
type PersonalOrder = { id: string; business_id: string; shop_name: string; slug: string; timezone?: string;
  order: { status: PrintStatus; created_at: string; fulfilment_mode: string; copies: number; options_snapshot: Record<string, string>;
    requested_deadline_at: string | null; confirmed_deadline_at: string | null; price_minor: number | null; currency: string };
  configuration: { total_minor?: number; lines?: { document_id: string; copies?: number; options_snapshot?: Record<string,string>; base_snapshot?: { copies?: number; options_snapshot?: Record<string,string> } }[] } | null;
  documents: { id: string; original_name: string; status: string; retained: boolean }[] };
export type AccountReturn = { recovery?: Session; invalid?: boolean };
export function parseAccountReturn(hash: string, state?: { received: string | null; expected: string; expires: number; now?: number }): AccountReturn | null {
  const p = new URLSearchParams(hash.replace(/^#/, ""));
  if (!p.has("access_token") && !p.has("error_code") && !p.has("error_description") && !p.has("error")) return null;
  if (p.has("error_code") || p.has("error_description") || p.has("error")) return { invalid: true };
  if (p.get("type") !== "recovery") return {};
  if (!state || !/^[A-Za-z0-9_-]{43}$/.test(state.expected) || state.received !== state.expected || !Number.isFinite(state.expires) || state.expires <= (state.now ?? Date.now())) return { invalid: true };
  const access_token = p.get("access_token"), refresh_token = p.get("refresh_token");
  return access_token && refresh_token && access_token.length <= 8192 && refresh_token.length <= 8192
    ? { recovery: { access_token, refresh_token } } : { invalid: true };
}
const recoveryKey = "go-print-recovery-state-v1";
export function readAccountReturn(): AccountReturn | null {
  let state;
  try { const saved = JSON.parse(localStorage.getItem(recoveryKey) ?? "null");
    if (saved) state = { received: new URLSearchParams(location.search).get("recovery_state"), expected: saved.value, expires: saved.expires };
  } catch { /* A missing browser-bound state never authenticates a recovery. */ }
  const result = parseAccountReturn(location.hash, state);
  if (result?.recovery) try { localStorage.removeItem(recoveryKey); } catch { /* consumed in memory */ }
  return result;
}
export function accountError(error: unknown, lang: Lang) {
  const code = error instanceof ApiError ? error.code : "";
  const es = lang === "es";
  if (/NOT_CONFIGURED|UNAVAILABLE/.test(code)) return es ? "Este servicio aún no está disponible. Puedes continuar como invitado." : "This service is not available yet. You can continue as a guest.";
  if (/TRY_LATER/.test(code)) return es ? "Demasiados intentos. Espera unos minutos." : "Too many attempts. Please wait a few minutes.";
  if (/CHECK_FIELDS/.test(code)) return es ? "Revisa los campos indicados." : "Please check the fields.";
  return es ? "No se ha podido completar el acceso. Comprueba tus datos y la verificación del correo." : "Access could not be completed. Check your details and email verification.";
}

export function usePrintAccount() {
  const [capabilities, setCapabilities] = useState<Capabilities>({ accounts: false, registration: false, recovery: false });
  const [user, setUser] = useState<Account | null>(null);
  const current = useRef<Session | null>(null), userRef = useRef<Account | null>(null), generation = useRef(0);
  const coordinator = useRef<ReturnType<typeof createStaffRequestCoordinator> | null>(null);
  function publish(session: Session | null, identity = userRef.current) {
    current.current = session;
    if (!session) identity = null;
    const changed = userRef.current?.id !== identity?.id;
    userRef.current = identity; setUser(identity);
    setPersonalOrderIdentity(identity?.id ?? null, session?.access_token ?? null);
    if (changed) window.dispatchEvent(new Event("go-print-session-cleared"));
  }
  if (!coordinator.current) coordinator.current = createStaffRequestCoordinator({
    current: () => current.current,
    publish: session => publish(session), expired() {}, refreshPath: base + "/refresh",
  });
  useEffect(() => { let alive = true;
    request<unknown>(base + "/capabilities").then(c => { if (alive) setCapabilities(accountCapabilities(c)); }).catch(() => {});
    return () => { alive = false; };
  }, []);
  async function login(email: string, password: string) {
    const epoch = ++generation.current;
    const next = await request<Session & { user: Account }>(base + "/login", json({ email, password }));
    if (epoch !== generation.current) throw new ApiError("ACCOUNT_SESSION_CHANGED",401);
    publish(next, next.user);
  }
  async function recovery(session: Session) {
    const epoch = ++generation.current;
    const identity = await request<Account>(base + "/me", { headers: { Authorization: `Bearer ${session.access_token}` } });
    if (epoch !== generation.current) throw new ApiError("ACCOUNT_SESSION_CHANGED",401);
    publish(session, identity);
  }
  async function logout() {
    ++generation.current;
    const token = current.current?.access_token;
    // Clear first: a late revocation must never erase a subsequent user's login.
    publish(null);
    try { if (token) await request(base + "/logout", json({}, { Authorization: `Bearer ${token}` })); return true; }
    catch { return false; }
  }
  return { user, capabilities, login, recovery, logout,
    send: <T,>(path: string, init?: RequestInit) => coordinator.current!<T>(path, init) };
}
type Controller = ReturnType<typeof usePrintAccount>;
type View = "register" | "login" | "check_email" | "recover" | "password" | "history" | "businesses" | "enrollment" | "detail";
export function AccountWorkspace({ lang, professional, controller, initialReturn, onClose }: {
  lang: Lang; professional: boolean; controller: Controller; initialReturn?: AccountReturn | null; onClose(): void;
}) {
  const es = lang === "es", root = useRef<HTMLElement>(null);
  const [view, setView] = useState<View>(initialReturn?.recovery ? "password" : controller.user ? (professional ? "businesses" : "history") : initialReturn ? "login" : "register");
  const [email, setEmail] = useState(""), [password, setPassword] = useState(""), [name, setName] = useState("");
  const [company, setCompany] = useState({ legal_name: "", tax_id: "", trading_name: "", address: "" });
  const [slug, setSlug] = useState(""), [busy, setBusy] = useState(false), inFlight = useRef(false);
  const [error, setError] = useState<unknown>(initialReturn?.invalid ? new ApiError("ACCOUNT_ACCESS_FAILED",401) : null);
  const [notice, setNotice] = useState("");
  const [orders, setOrders] = useState<PersonalOrder[]>([]), [next, setNext] = useState<number | null>(0);
  const [loading, setLoading] = useState(false);
  const [businesses, setBusinesses] = useState<Business[]>([]), [selected, setSelected] = useState<PersonalOrder | null>(null);
  useSurfaceViewport(true, root, view);
  const available = controller.capabilities;
  const titles: Record<View, string> = { register: professional ? "Crear cuenta profesional" : "Crear cuenta", login: "Acceso", check_email: "Revisa tu correo", recover: "Recuperar acceso", password: "Nueva contraseña", history: "Mis pedidos", businesses: "Mi establecimiento", enrollment: "Alta de establecimiento", detail: "Mi pedido" };
  const english: Record<View,string> = { register: professional ? "Create a professional account" : "Create an account", login:"Sign in", check_email:"Check your email", recover:"Recover access", password:"New password", history:"My orders", businesses:"My business", enrollment:"Register a business", detail:"My order" };
  async function perform(action: () => Promise<void>) {
    if (inFlight.current) return;
    inFlight.current = true; setBusy(true); setError(null); setNotice("");
    try { await action(); } catch (e) { setError(e); }
    finally { inFlight.current = false; setBusy(false); }
  }
  useEffect(() => {
    setOrders([]); setBusinesses([]); setSelected(null); setNext(0);
    if (!controller.user && ["history","businesses","detail","enrollment"].includes(view)) setView("login");
  }, [controller.user?.id]);
  useEffect(() => { let alive = true;
    if (!controller.user) return;
    if (["history","businesses"].includes(view)) setLoading(true);
    if (view === "history") controller.send<{ orders: PersonalOrder[]; next_offset: number | null }>(base + "/orders").then(data => { if (alive) { setOrders(data.orders); setNext(data.next_offset); } }).catch(e => { if (alive) setError(e); }).finally(()=>{if(alive)setLoading(false);});
    if (view === "businesses") controller.send<Business[]>(base + "/businesses").then(data => { if (alive) setBusinesses(data); }).catch(e => { if (alive) setError(e); }).finally(()=>{if(alive)setLoading(false);});
    return () => { alive = false; };
  }, [view, controller.user?.id]);
  useEffect(() => {
    if (initialReturn?.recovery) void perform(async () => { await controller.recovery(initialReturn.recovery!); });
  }, []);
  async function submit(event: FormEvent) {
    event.preventDefault();
    await perform(async () => {
      if (view === "register") {
        const data = printAccountRegistrationSchema.safeParse({ email, password, full_name: name, kind: professional ? "professional" : "customer" });
        if (!data.success) throw new ApiError("ACCOUNT_CHECK_FIELDS",400);
        await request(base + "/register", json(data.data)); setPassword(""); setView("check_email");
      } else if (view === "login") { await controller.login(email,password); setPassword(""); setView(professional ? "businesses" : "history"); }
      else if (view === "recover") {
        const nonce = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/g,"");
        // Store only a short-lived browser-binding nonce: never a token, email or password.
        try { localStorage.setItem(recoveryKey,JSON.stringify({value:nonce,expires:Date.now()+30*60000})); }
        catch { throw new ApiError("ACCOUNT_RECOVERY_STATE_UNAVAILABLE",503); }
        await request(base + "/recover", json({ email, state:nonce })); setView("check_email");
      }
      else if (view === "password") {
        await controller.send(base + "/password", json({ password })); setPassword("");
        await controller.logout(); setView("login");
      } else if (view === "enrollment") {
        const data = printEnrollmentSchema.safeParse(company);
        if (!data.success) throw new ApiError("ACCOUNT_CHECK_FIELDS",400);
        await controller.send(base + "/businesses", json(data.data)); setView("businesses");
      }
    });
  }
  const isForm = ["register","login","recover","password","enrollment"].includes(view);
  const parent = view === "detail" ? "history" : view === "enrollment" ? "businesses" : ["recover","check_email"].includes(view) ? "login" : null;
  return <main ref={root} className="orbital-shell account-surface" data-floating-navigation="true">
    <section className="work-window" aria-label={es ? titles[view] : english[view]}>
      <header className="work-header"><h1>{es ? titles[view] : english[view]}</h1></header>
      <div className="work-body">
        {Boolean(error) && <p className="notice danger" role="alert">{accountError(error,lang)}</p>}
        {notice && <p role="status">{notice}</p>}
        {loading && <p role="status">{es?"Cargando…":"Loading…"}</p>}
        {!available.accounts && <p role="status">{es ? "Las cuentas aún no están activadas en esta demo. La impresión como invitado sigue disponible." : "Accounts are not enabled in this demo yet. Guest printing remains available."}</p>}
        {available.accounts && !available.registration && ["register","recover"].includes(view) && <p role="status">{es ? "La verificación por correo todavía no está configurada. No se puede completar el registro." : "Email verification is not configured yet. Registration cannot be completed."}</p>}
        {isForm && <form className="workspace-section account-form" onSubmit={submit}>
          {view === "register" && <label className="field">{es ? "Nombre" : "Name"}<input autoComplete="name" required maxLength={200} value={name} onChange={e=>setName(e.target.value)} disabled={busy}/></label>}
          {["register","login","recover"].includes(view) && <label className="field">Email<input type="email" autoComplete="username" autoCapitalize="none" autoCorrect="off" required maxLength={254} value={email} onChange={e=>setEmail(e.target.value)} disabled={busy}/></label>}
          {["register","login","password"].includes(view) && <label className="field">{view !== "login" ? (es ? "Contraseña · mínimo 12 caracteres" : "Password · at least 12 characters") : (es ? "Contraseña" : "Password")}<input type="password" autoComplete={view==="login"?"current-password":"new-password"} required minLength={view==="login"?1:12} maxLength={128} value={password} onChange={e=>setPassword(e.target.value)} disabled={busy}/></label>}
          {view === "enrollment" && Object.entries(company).map(([key,value])=><label className="field" key={key}>{({legal_name:es?"Razón social":"Legal name",tax_id:es?"NIF / CIF":"Tax ID",trading_name:es?"Nombre comercial (opcional)":"Trading name (optional)",address:es?"Dirección":"Address"} as Record<string,string>)[key]}<input required={key!=="trading_name"} value={value} onChange={e=>setCompany(c=>({...c,[key]:e.target.value}))} maxLength={key==="address"?4000:key==="tax_id"?32:200} disabled={busy}/></label>)}
          <button className="primary" disabled={busy || !available.accounts || (["register","recover"].includes(view) && !available.registration) || (view==="password" && !controller.user)}>{busy ? (es?"Procesando…":"Working…") : view==="register" ? (es?"Registrarse":"Register") : view==="login" ? (es?"Entrar":"Sign in") : view==="enrollment" ? (es?"Enviar solicitud":"Submit application") : view==="password" ? (es?"Guardar contraseña":"Save password") : (es?"Enviar correo":"Send email")}</button>
        </form>}
        {view === "register" && <button onClick={()=>{setView("login");setError(null);}}>{es?"Ya tengo cuenta · Acceso":"Already registered · Sign in"}</button>}
        {view === "login" && <button onClick={()=>{setView("recover");setError(null);}}>{es?"Recuperar acceso":"Recover access"}</button>}
        {view === "check_email" && <><p role="status">{es?"Si la solicitud puede procesarse, recibirás un correo. Abre su enlace y después inicia sesión aquí. Todavía no has iniciado sesión." : "If the request can be processed, you will receive an email. Open its link, then sign in here. You are not signed in yet."}</p><button onClick={()=>setView("login")}>{es?"Acceder":"Sign in"}</button></>}
        {controller.user && ["history","businesses"].includes(view) && <div className="button-row"><span>{controller.user.email}</span><button onClick={()=>void perform(async()=>{const revoked=await controller.logout();setView("login");if(!revoked)setNotice(es?"Sesión cerrada en este navegador; el servicio no ha confirmado su cierre." : "Signed out of this browser; the service has not confirmed revocation.");})}>{es?"Cerrar sesión":"Sign out"}</button></div>}
        {controller.user && view === "history" && <section className="personal-history">
          {orders.map(row=><button key={`${row.business_id}:${row.id}`} className={`order-card ${["entregado","rechazado","cancelado"].includes(row.order.status)?"state-finished":"state-pending"}`} onClick={()=>void perform(async()=>{
            const fresh = await controller.send<{order: Partial<PersonalOrder["order"]>;documents: PersonalOrder["documents"]}>(`${businessPath(row.business_id)}/orders/${row.id}`);
            setSelected({...row,order:{...row.order,...fresh.order},documents:row.documents.map(d=>({...d,...fresh.documents.find(x=>x.id===d.id)}))}); setView("detail");
          })}><strong>{row.shop_name}</strong><span>{statusLabel(row.order.status,lang)}</span><span>{dateLabel(row.order.created_at,lang,row.timezone??"UTC")}</span><span>{row.order.fulfilment_mode==="immediate"?(es?"Imprimir ahora":"Print now"):(es?"Recogida en establecimiento":"Shop collection")}</span><span>{es?"Ver pedido":"View order"}</span></button>)}
          {!orders.length && !error && !loading && <p>{es?"No hay pedidos asociados a esta cuenta." : "No orders are associated with this account."}</p>}
          {next!==null && orders.length>0 && <button onClick={()=>void perform(async()=>{const more=await controller.send<{orders:PersonalOrder[];next_offset:number|null}>(base+`/orders?offset=${next}`);setOrders(v=>[...v,...more.orders.filter(r=>!v.some(o=>o.id===r.id))]);setNext(more.next_offset);})} disabled={busy}>{es?"Más pedidos":"More orders"}</button>}
        </section>}
        {controller.user && view === "detail" && selected && <PersonalOrderDetails row={selected} lang={lang}/>}
        {controller.user && view === "businesses" && <section className="workspace-section">
          {businesses.map(b=><article key={b.id}><h2>{b.name}</h2>{!b.verified ? <p role="status">{es?"Solicitud pendiente de verificación empresarial. Todavía no tiene permisos de gestión." : "Business verification is pending. Management access has not been granted."}</p> : <><label className="field">{es?"Nombre del enlace de impresión":"Print link name"}<input value={slug} onChange={e=>setSlug(e.target.value)} pattern="[a-z0-9]+(-[a-z0-9]+)*" maxLength={80}/></label><button disabled={busy||!slug} onClick={()=>void perform(async()=>{const shop=await controller.send<{slug:string}>(base+"/shops",json({business_id:b.id,slug}));location.assign(`/imprimir/${encodeURIComponent(shop.slug)}/panel?configurar=1`);})}>{es?"Configurar GO Imprimir":"Configure GO Print"}</button></>}</article>)}
          {businesses.length===0 && !loading && !error && <button onClick={()=>setView("enrollment")}>{es?"Crear establecimiento":"Create a business"}</button>}
        </section>}
      </div>
    </section>
    <FloatingNavigation lang={lang} audience={professional?"staff":"client"} depth={parent?2:1} onBack={()=>parent?setView(parent):onClose()} onHome={onClose}/>
  </main>;
}

export function PersonalOrderDetails({row,lang}:{row:PersonalOrder;lang:Lang}) {
  const es=lang==="es", zone=row.timezone??"UTC";
  const describe=(o:Record<string,string>|undefined)=>o ? [o.paper_size,o.color_mode==="color"?(es?"Color":"Colour"):o.color_mode==="black_white"?(es?"Blanco y negro":"Black and white"):null,o.sides==="double"?(es?"Doble cara":"Double-sided"):o.sides==="single"?(es?"Una cara":"Single-sided"):null,o.paper_type].filter(Boolean).join(" · ") : "";
  return <section className="workspace-section"><h2>{row.shop_name}</h2><p>{statusLabel(row.order.status,lang)} · {dateLabel(row.order.created_at,lang,zone)}</p>
    <p>{describe(row.order.options_snapshot)} · {row.order.copies} {es?"copias en la opción principal":"copies for the main option"}</p>
    {row.order.requested_deadline_at && <p>{es?"Recogida solicitada: ":"Requested collection: "}{dateLabel(row.order.requested_deadline_at,lang,zone)}</p>}
    {row.order.confirmed_deadline_at && <p>{es?"Recogida confirmada: ":"Confirmed collection: "}{dateLabel(row.order.confirmed_deadline_at,lang,zone)}</p>}
    <p>{money(row.configuration?.total_minor??row.order.price_minor,row.order.currency,lang)}</p>
    {row.slug && <><PrivateOrderQr access={{business:row.business_id,order:row.id,lang}} slug={row.slug} lang={lang}/><OrderAccessActions access={{business:row.business_id,order:row.id,lang}} slug={row.slug} lang={lang}/></>}
    {row.documents.map(d=>{const line=row.configuration?.lines?.find(l=>l.document_id===d.id);return <article key={d.id}><strong>{d.original_name}</strong>{line && <p>{describe(line.options_snapshot??line.base_snapshot?.options_snapshot)} · {line.copies??line.base_snapshot?.copies} {es?"copias":"copies"}</p>}<p>{d.status==="deleted"||d.status==="expired"?(es?"Documento eliminado o caducado":"Document deleted or expired"):d.retained?(es?"Conservado según su plazo de retención":"Retained according to its retention period"):(es?"Archivo no disponible para abrir o reutilizar":"File unavailable for opening or reuse")}</p></article>;})}
  </section>;
}
