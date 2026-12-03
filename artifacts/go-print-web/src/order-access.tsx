import { useEffect, useState } from "react";
import { ApiError, copyText, privateLink, orderPath, privateHeaders, request } from "./api";
import { QrCode } from "./qr";
import type { Lang, PrivateAccess } from "./types";

// QR grants read access only. Never put account credentials, upload/control
// grants, pickup codes, document names or other personal data in the QR.
export function orderQrLink(access: PrivateAccess, origin: string, slug: string) {
  return privateLink({ business: access.business, order: access.order, token: access.token, lang: access.lang }, origin, slug);
}

export function OrderAccessActions({ access, slug, lang }: { access: PrivateAccess; slug: string; lang: Lang }) {
  const [message, setMessage] = useState("");
  const es = lang === "es";
  async function save(share: boolean) {
    const url = privateLink({ ...access, lang }, location.origin, slug);
    try {
      if (share && navigator.share) {
        await navigator.share({ title: "GO Imprimir", url });
        setMessage("");
      } else {
        try {
          await copyText(url);
          setMessage(es ? "Acceso privado copiado" : "Private access copied");
        } catch {
          // HTTP private demos may lack the clipboard/share APIs. Save a text
          // link at the user's request; do not reveal editable token fields.
          const blob = URL.createObjectURL(new Blob([url], { type: "text/plain;charset=utf-8" }));
          const link = document.createElement("a");
          link.href = blob; link.download = "GO-Imprimir-acceso-privado.txt";
          document.body.append(link); link.click(); link.remove();
          setTimeout(() => URL.revokeObjectURL(blob), 1000);
          setMessage(es ? "Acceso guardado. Conserva este enlace privado para volver al pedido." : "Access saved. Keep this private link to return to the order.");
        }
      }
    } catch (error) {
      if ((error as Error).name === "AbortError") return;
      setMessage(es ? "No se pudo compartir. Prueba a copiar el acceso." : "Could not share. Try copying the access link.");
    }
  }
  return <div className="order-access-actions">
    <button type="button" onClick={() => void save(true)}>{es ? "Guardar o compartir acceso" : "Save or share access"}</button>
    <button type="button" onClick={() => void save(false)}>{es ? "Copiar acceso privado" : "Copy private access"}</button>
    {message && <p role="status">{message}</p>}
  </div>;
}

export function PrivateOrderQr({ access, slug, lang }: { access: PrivateAccess; slug: string; lang: Lang }) {
  const [ready, setReady] = useState(false), [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    setReady(false);
    setFailed(false);
    request<{slug:string;order:string;expires_at:string}>(orderPath(access)+"/qr",{headers:privateHeaders(access)})
      .then(value=>{if(!value||value.slug!==slug||value.order!==access.order||!Number.isFinite(Date.parse(value.expires_at)))throw new ApiError("PRINT_QR_UNAVAILABLE",410);if(alive)setReady(true);})
      .catch(()=>{if(alive)setFailed(true);});
    return () => { alive = false; };
  }, [access.business, access.order, access.token, slug, lang]);
  return <details className="private-order-qr" open><summary>{lang === "es" ? "QR privado del pedido" : "Private order QR"}</summary>
    {ready && <QrCode value={orderQrLink({...access,lang},location.origin,slug)} lang={lang} label={lang==="es"?"Acceso autorizado al pedido":"Authorised order access"}/>}
    {failed && <p role="status">{lang === "es" ? "QR no disponible o acceso caducado. Consulta el pedido con tu acceso autorizado." : "QR unavailable or access expired. Use your authorised order access."}</p>}
  </details>;
}
