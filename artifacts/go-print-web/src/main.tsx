import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { parsePrivateLink } from "./api";
import { PublicShop } from "./public";
import { StaffPanel } from "./staff";
import { AccountWorkspace, readAccountReturn, usePrintAccount } from "./accounts";
import { words } from "./i18n";
import { qrAccess, qrDestination, type PrintQrReference } from "./qr-links";
import type { Lang, PrivateAccess } from "./types";
import "./styles.css";
let initialAccess: PrivateAccess | null = null,
  initialError = "";
const initialProfessionalAccount = new URLSearchParams(location.search).has("empresa");
const initialAccountReturn = readAccountReturn() ??
  (location.pathname === "/imprimir/cuenta" && new URLSearchParams(location.search).has("error_code") ? { invalid: true } : null);
try {
  if (!initialAccountReturn)
  initialAccess = parsePrivateLink(location.hash);
} catch {
  initialError = "INVALID_PRIVATE_LINK";
}
if (location.hash || initialAccountReturn) history.replaceState(null, "", location.pathname);
const match = location.pathname.match(
  /^\/imprimir\/([a-z0-9-]+)(\/panel)?\/?$/,
);
function App() {
  const account = usePrintAccount();
  const [accountScreen, setAccountScreen] = useState<{ professional: boolean; incoming?: typeof initialAccountReturn } | null>(
    initialAccountReturn || location.pathname === "/imprimir/cuenta" || (initialAccess&&!initialAccess.token&&!match?.[2])
      ? { professional: initialProfessionalAccount, incoming: initialAccountReturn??{} } : null,
  );
  const [lang, setLang] = useState<Lang>(
    initialAccess?.lang ?? (navigator.language.startsWith("es") ? "es" : "en"),
  );
  const [audience, setAudience] = useState<"client" | "staff">(
    match?.[2] ? "staff" : "client",
  );
  const [staffAuthorised, setStaffAuthorised] = useState(false);
  const [incomingAccess, setIncomingAccess] = useState(match?.[2]?null:initialAccess);
  const [staffQr, setStaffQr] = useState<PrintQrReference|null>(match?.[2] && initialAccess ? {kind:"order",slug:match[1],business:initialAccess.business,order:initialAccess.order} : null);
  const [accessError, setAccessError] = useState(initialError);
  const resumeAccountOrder=useRef<PrivateAccess|null>(initialAccess&&!initialAccess.token&&!match?.[2]?initialAccess:null);
  useEffect(()=>{if(account.user&&resumeAccountOrder.current){setIncomingAccess({...resumeAccountOrder.current});resumeAccountOrder.current=null;setAccountScreen(null);setAudience("client");}},[account.user?.id]);
  const wasAuthorised = useRef(false);
  useEffect(() => {
    if (wasAuthorised.current && !staffAuthorised)
      window.dispatchEvent(new Event("go-print-session-cleared"));
    wasAuthorised.current = staffAuthorised;
  }, [staffAuthorised]);
  const slug = match?.[1] === "cuenta" ? undefined : match?.[1],
    es = lang === "es",
    t = words[lang];
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  useEffect(() => {
    const openLink = () => {
      if (!location.hash) return;
      const accountReturn = readAccountReturn();
      if (accountReturn) {
        history.replaceState(null, "", location.pathname);
        setAccountScreen({professional:false,incoming:accountReturn}); setAudience("client"); return;
      }
      const professionalLink=location.pathname.replace(/\/$/,"").endsWith("/panel");
      try {
        const access = parsePrivateLink(location.hash);
        setAccessError("");
        if(professionalLink&&access)setStaffQr({kind:"order",slug:match![1],business:access.business,order:access.order});
        else {
          setIncomingAccess(access);
          if(access&&!access.token&&!account.user){resumeAccountOrder.current=access;setAccountScreen({professional:false,incoming:{}});}
        }
        if (access) setLang(access.lang);
      } catch {
        setIncomingAccess(null); setAccessError("INVALID_PRIVATE_LINK");
      }
      history.replaceState(null, "", location.pathname);
      setAudience(professionalLink?"staff":"client");
    };
    window.addEventListener("hashchange", openLink);
    return () => window.removeEventListener("hashchange", openLink);
  }, [account.user?.id]);
  useEffect(() => {
    const pop = () =>
      setAudience(location.pathname.endsWith("/panel") ? "staff" : "client");
    window.addEventListener("popstate", pop);
    return () => window.removeEventListener("popstate", pop);
  }, []);
  function context(value: "client" | "staff") {
    setAccountScreen(null);
    if (value === audience || !slug) return;
    history.pushState(
      null,
      "",
      `/imprimir/${slug}${value === "staff" ? "/panel" : ""}`,
    );
    setAudience(value);
  }
  function openQr(reference:PrintQrReference,mode:"client"|"staff") {
    if(reference.slug!==slug){location.assign(qrDestination(reference,location.origin,lang,mode==="staff"));return;}
    setAccountScreen(null);setAccessError("");
    if(reference.kind==="order") {
      if(mode==="staff")setStaffQr({...reference,token:undefined});
      else setIncomingAccess(qrAccess(reference,lang));
    }
    context(reference.kind==="shop"?"client":mode);
  }
  return (
    <div className="app-frame">
      <header className="topbar">
        <div className="brand" aria-label="GO Imprimir">
          <span className="brand-go">GO</span>
          <span className="brand-rule" />
          <span>Imprimir</span>
        </div>
        <div
          className="audience-switch"
          aria-label={es ? "Contexto GO" : "GO context"}
        >
          <button
            aria-pressed={audience === "client"}
            onClick={() => context("client")}
          >
            {es ? "Cliente" : "Customer"}
          </button>
          <button
            aria-pressed={audience === "staff"}
            onClick={() => context("staff")}
          >
            {staffAuthorised
              ? es
                ? "Empresa"
                : "Business"
              : es
                ? "Profesional"
                : "Staff"}
          </button>
        </div>
        <div className="languages" aria-label={t.language}>
          {(["es", "en"] as const).map((value) => (
            <button
              key={value}
              lang={value}
              aria-pressed={lang === value}
              onClick={() => setLang(value)}
            >
              {value.toUpperCase()}
            </button>
          ))}
        </div>
      </header>
      {audience === "client" && !accountScreen && <div className="account-entry"><button onClick={()=>setAccountScreen({professional:false})}>{account.user ? (es?"Mis pedidos":"My orders") : (es?"Registrarse":"Register")}</button></div>}
      {accountScreen && <AccountWorkspace lang={lang} controller={account} professional={accountScreen.professional} initialReturn={accountScreen.incoming} onClose={()=>setAccountScreen(null)}/>}
      {!slug ? (
        !accountScreen && <main className="entry-message">
          <h1>GO Imprimir</h1>
          <p>{t.wrongLink}</p>
        </main>
      ) : (
        <>
          <div className="app-surface" hidden={audience !== "client" || Boolean(accountScreen)}>
              <PublicShop
                slug={slug}
                lang={lang}
                initialAccess={incomingAccess}
                initialError={accessError || undefined}
                active={audience === "client" && !accountScreen}
                onQrOpen={openQr}
                personalRequest={account.user?account.send:undefined}
              />
          </div>
          <div className="app-surface" hidden={audience !== "staff" || Boolean(accountScreen)}>
            <StaffPanel
              slug={slug}
              lang={lang}
              onAuthorisedChange={setStaffAuthorised}
              onRegister={()=>setAccountScreen({professional:true})}
              accountLogin={account.capabilities.accounts}
              incomingQr={staffQr}
              onQrOpen={openQr}
            />
          </div>
        </>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
