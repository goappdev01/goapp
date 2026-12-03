import { ApiError } from "./api";
import { words } from "./i18n";
import type { Lang } from "./types";
export function ErrorNotice({ error, lang }: { error: unknown; lang: Lang }) {
  if (!error) return null;
  const code =
    error instanceof Error && error.name === "ZodError"
      ? "INVALID_PRINT_REQUEST"
      : error instanceof ApiError
        ? error.code
        : error instanceof Error
          ? error.message
          : "REQUEST_FAILED";
  const explanations: Record<string, [string, string]> = {
    INVALID_PRINT_QR: ["Este QR no es un enlace válido de GO Imprimir de este sitio.","This QR is not a valid GO Print link for this site."],
    PRINT_QR_NOT_CONFIGURED: ["El acceso QR todavía no está disponible en este servidor.","QR access is not available on this server yet."],
    PRINT_QR_NOT_CONFIRMED: ["Confirma primero el pedido para disponer de su QR.","Confirm the order first to obtain its QR."],
    PRINT_QR_EXPIRED: ["Este acceso QR ha caducado.","This QR access has expired."],
    PRINT_QR_REVOKED: ["Este acceso QR ha sido revocado.","This QR access has been revoked."],
    INVALID_PRIVATE_LINK: [
      "Comprueba que has pegado el enlace privado completo de esta imprenta.",
      "Check that you pasted this shop's complete private link.",
    ],
    PRINT_ORDER_NOT_FOUND: [
      "Este enlace no permite consultar el pedido o ha caducado.",
      "This link cannot access the order or has expired.",
    ],
    DEVICE_CAPABILITY_MISMATCH: [
      "La configuración no coincide con las capacidades detectadas. Actualiza la detección y revisa formatos, caras, materiales, bandejas y límites. Conservamos tus cambios.",
      "These settings do not match detected capabilities. Refresh discovery and review sizes, sides, media, bins and limits. Your changes are preserved.",
    ],
    AGENT_NOT_PAIRED: [
      "Asocia un agente autorizado de este establecimiento antes de habilitar la impresora.",
      "Pair an authorised agent for this business before enabling the printer.",
    ],
    PRINTER_NOT_ASSOCIATED: [
      "Asocia una cola e indica una combinación antes de probar la impresora.",
      "Associate a queue and configure a profile before testing the printer.",
    ],
    INVALID_PRINT_REQUEST: [
      "Revisa las opciones, las copias y los límites de archivos.",
      "Check the options, copies and file limits.",
    ],
    DEADLINE_NOT_FUTURE: [
      "Elige una fecha y hora futuras.",
      "Choose a future date and time.",
    ],
    INSUFFICIENT_LEAD_TIME: [
      "La fecha elegida no respeta la antelación mínima de la imprenta.",
      "The requested time does not allow the shop's minimum lead time.",
    ],
    DEADLINE_TOO_FAR: [
      "La fecha supera el plazo máximo de reserva de esta imprenta.",
      "This date is beyond the shop's advance booking window.",
    ],
    PRINT_ACCESS_DENIED: [
      "Esta cuenta no tiene permiso para gestionar esta imprenta.",
      "This account cannot manage this shop.",
    ],
    PRINT_AUTH_REQUIRED: [
      "Vuelve a iniciar sesión con tu cuenta autorizada. Los datos del formulario se conservan.",
      "Sign in again with your authorised account. Your form data is preserved.",
    ],
    PRINT_SHOP_NOT_FOUND: [
      "El enlace de la imprenta no está disponible.",
      "The shop link is unavailable.",
    ],
    PRINT_REASON_REQUIRED: [
      "Escribe el motivo antes de enviar esta decisión.",
      "Enter a reason before sending this decision.",
    ],
    PRINT_CAPACITY_EXCEEDED: [
      "La franja ya no tiene capacidad. Actualiza y elige otra franja.",
      "This slot has no remaining capacity. Refresh and choose another.",
    ],
    DRAWER_UNAVAILABLE: [
      "La gaveta ya no está libre. Actualiza y elige otra.",
      "The drawer is no longer free. Refresh and choose another.",
    ],
    COPY_MANUALLY: [
      "Selecciona y copia el enlace que aparece en el cuadro.",
      "Select and copy the link shown in the box.",
    ],
    DOCUMENT_NOT_VALIDATED: [words.es.noScanner, words.en.noScanner],
    PRINT_TARIFF_MISSING: [
      "Esta modalidad no tiene una tarifa activa. Actualiza las modalidades o elige una solicitud especial.",
      "This modality has no active tariff. Refresh the options or choose a special request.",
    ],
    PRINT_TARIFF_CHANGED: [
      "Las tarifas han cambiado. Conservamos tu borrador: actualiza el cálculo, revisa el importe y confírmalo de nuevo.",
      "The tariffs changed. Your draft is preserved: refresh the calculation, review the amount and confirm it again.",
    ],
    PRINT_PRICE_CHANGED: [
      "El cálculo ha cambiado. Actualiza y revisa el importe antes de volver a confirmarlo.",
      "The calculation changed. Refresh and review the amount before confirming it again.",
    ],
    PRINT_PRICE_NOT_READY: [
      "El importe todavía no está listo para confirmar. Guarda los cambios y espera el análisis real.",
      "The amount is not ready to confirm. Save the changes and await real analysis.",
    ],
    PRINT_PRICE_ALREADY_CONFIRMED: [
      "El importe aceptado se conserva. Este pedido ya no admite cambios económicos.",
      "The accepted amount is preserved. This order no longer accepts price changes.",
    ],
    PRINT_SELECTION_CLOSED: [
      "Las modalidades de este pedido ya no se pueden modificar.",
      "The selections for this order can no longer be changed.",
    ],
    QUOTE_EXPIRED: [
      "El plazo solicitado ha vencido. No se ha confirmado ningún importe nuevo; prepara una nueva solicitud con una fecha futura.",
      "The requested deadline expired. No new amount was confirmed; prepare a new request with a future date.",
    ],
  };
  return (
    <div role="alert" className="notice danger">
      <strong>
        {code.includes("CONFLICT") ? words[lang].version : words[lang].error}
      </strong>
      {explanations[code] && <p>{explanations[code][lang === "es" ? 0 : 1]}</p>}
      {!explanations[code]&&<p>{lang==="es"?"No se ha completado la operación. Revisa los datos e inténtalo de nuevo.":"The operation did not complete. Check your input and try again."}</p>}
    </div>
  );
}
