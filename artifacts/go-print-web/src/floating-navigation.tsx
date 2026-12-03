import type { Lang } from "./types";

/** Show only distinct destinations; the wrapper never captures gestures. */
export function FloatingNavigation({
  lang, audience, depth, overlayOpen = false, onBack, onHome,
}: {
  lang: Lang;
  audience: "client" | "staff";
  depth: number;
  overlayOpen?: boolean;
  onBack(): void;
  onHome(): void;
}) {
  if (!depth && !overlayOpen) return null;
  const es = lang === "es";
  const homeIsDistinct = depth > 1 || (overlayOpen && depth > 0);
  return (
    <nav className="floating-navigation" aria-label={es ? "Cerrar y regresar" : "Close and return"}>
      <button type="button" aria-label={audience === "staff" ? (es ? "Retroceder" : "Back") : (es ? "Volver una profundidad" : "Back one depth")} onClick={onBack}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m5 9 7 7 7-7" />
        </svg>
      </button>
      {homeIsDistinct && (
        <button type="button" aria-label={audience === "staff" ? (es ? "Inicio profesional" : "Staff home") : (es ? "Volver al núcleo principal" : "Return to main core")} onClick={onHome}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m5 5 7 7 7-7 M5 13l7 7 7-7" />
          </svg>
        </button>
      )}
    </nav>
  );
}
