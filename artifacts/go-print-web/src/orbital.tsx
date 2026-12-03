import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import type { Lang } from "./types";
import type { OrbitNavigation } from "./orbit-model";
import { pageOrbits } from "./orbit-model";
import { useSurfaceViewport } from "./staff-mobile";
import { FloatingNavigation } from "./floating-navigation";
import { clientOrbitLayout } from "./orbital-layout";

const paths: Record<string, string> = {
  files: "M7 3h7l4 4v14H7z M14 3v5h5 M3 7v14h1 M10 12h5 M10 16h5",
  upload: "M12 16V3 M7 8l5-5 5 5 M4 16v5h16v-5",
  copies: "M8 3h13v13H8z M3 8v13h13",
  options: "M5 3v18 M12 3v18 M19 3v18 M2 8h6 M9 16h6 M16 6h6",
  clock: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18 M12 7v6l4 2",
  send: "M3 3l19 9-19 9 4-9-4-9 M7 12h15",
  activity: "M2 12h5l3-8 4 16 3-8h5",
  quote: "M4 4h16v13H9l-5 4z M8 8h8 M8 12h5",
  check: "M4 12l5 5L20 6",
  close: "M5 5l14 14 M19 5L5 19",
  package: "M3 7l9-4 9 4v12l-9 3-9-3z M3 7l9 4 9-4 M12 11v11 M8 5l9 4",
  print: "M7 8V3h10v5 M7 17H3V8h18v9h-4 M7 13h10v9H7z M17 10h1",
  link: "M10 14l4-4 M8 16l-2 2a4 4 0 0 1-6-6l5-5a4 4 0 0 1 6 0 M16 8l2-2a4 4 0 0 1 6 6l-5 5a4 4 0 0 1-6 0",
  plus: "M12 4v16 M4 12h16",
  trash: "M3 6h18 M8 6V3h8v3 M5 6l1 15h12l1-15 M10 10v7 M14 10v7",
  mono: "M12 3a9 9 0 1 0 0 18z M12 3a9 9 0 0 1 0 18",
  colour:
    "M12 3a9 9 0 1 0 9 9c-1-3-4 1-6-1s2-5-3-8 M7 8h.01 M6 13h.01 M9 17h.01",
  archive: "M3 3h18v5H3z M5 8v13h14V8 M10 12h4",
  drawer: "M3 3h18v18H3z M3 12h18 M10 7h4 M10 16h4",
  search: "M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14 M15 15l6 6",
  qr: "M3 3h6v6H3z M15 3h6v6h-6z M3 15h6v6H3z M15 14h3v3h3v4h-6v-3 M12 3v9H3 M12 15v6",
  lock: "M6 10V7a6 6 0 0 1 12 0v3 M4 10h16v12H4z M12 14v4",
  note: "M4 3h16v18H4z M8 8h8 M8 12h8 M8 16h5",
};
export function OrbitIcon({ name }: { name: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name] ?? paths.files} />
    </svg>
  );
}
export function AiWorkspace({
  lang,
  audience,
  draft,
  onDraft,
  onClose,
  compact = false,
  floatingReturn = false,
}: {
  lang: Lang;
  audience: "client" | "staff";
  draft: string;
  onDraft(value: string): void;
  onClose(): void;
  compact?: boolean;
  floatingReturn?: boolean;
}) {
  if (compact)
    return (
      <section className="client-action">
        <p role="status">
          {lang === "es" ? "IA no disponible" : "AI unavailable"}
        </p>
        {!floatingReturn && <button type="button" onClick={onClose}>
          {lang === "es" ? "Volver" : "Back"}
        </button>}
      </section>
    );
  return (
    <section className="ai-workspace">
      <div className="offline-chip">
        <i />
        {lang === "es" ? "IA sin conectar" : "AI not connected"}
      </div>
      <h2>
        {lang === "es"
          ? audience === "client"
            ? "¿Qué necesitas imprimir?"
            : "¿Qué necesitas gestionar?"
          : audience === "client"
            ? "What would you like to print?"
            : "What would you like to manage?"}
      </h2>
      <p>
        {lang === "es"
          ? "Este espacio está preparado para la IA de GO. Por ahora, tu texto se queda aquí y ninguna operación se ejecuta."
          : "This space is ready for GO AI. For now, your text stays here and no operation is performed."}
      </p>
      <label className="field">
        {lang === "es"
          ? "Tu petición · borrador local"
          : "Your request · local draft"}
        <textarea
          rows={4}
          maxLength={2000}
          value={draft}
          onChange={(event) => onDraft(event.target.value)}
          placeholder={
            lang === "es"
              ? "Escribe lo que necesitas…"
              : "Describe what you need…"
          }
        />
      </label>
      <div className="button-row">
        <button className="primary" disabled>
          {lang === "es"
            ? "Enviar a IA · no disponible"
            : "Send to AI · unavailable"}
        </button>
        <button className="secondary" onClick={onClose}>
          {lang === "es" ? "Continuar manualmente" : "Continue manually"}
        </button>
      </div>
      <small>
        {lang === "es"
          ? "No se envían documentos ni datos a servicios externos. Las órbitas manuales sí están operativas."
          : "No documents or data are sent to external services. Manual orbits are operational."}
      </small>
    </section>
  );
}
export function OrbitalShell({
  lang,
  audience,
  navigation,
  title,
  subtitle,
  busy = false,
  toolbar,
  notice,
  children,
  onContinueManually,
  unifiedOrder = false,
  onNewOrder,
  onOrbitAction,
  onProfessionalAction,
  visibleOrbitIds,
}: {
  lang: Lang;
  audience: "client" | "staff";
  navigation: OrbitNavigation;
  title: string;
  subtitle?: string;
  busy?: boolean;
  toolbar?: ReactNode;
  notice?: ReactNode;
  children?: ReactNode;
  onContinueManually?(): void;
  unifiedOrder?: boolean;
  onNewOrder?(): void;
  onOrbitAction?(id: string): boolean;
  onProfessionalAction?(): void;
  visibleOrbitIds?: readonly string[];
}) {
  const [aiOpen, setAiOpen] = useState(false),
    [aiDraft, setAiDraft] = useState("");
  const pressTimer = useRef<ReturnType<typeof setTimeout> | null>(null),
    longPress = useRef(false);
  useEffect(
    () => () => {
      if (pressTimer.current) clearTimeout(pressTimer.current);
    },
    [],
  );
  const fixedClientRing = audience === "client";
  const shell = useRef<HTMLElement>(null);
  const keyboardOpen = useSurfaceViewport(true, shell, `${navigation.path.join("/")}:${aiOpen}`);
  const [compactLandscape, setCompactLandscape] = useState(false),
    [orbitPage, setOrbitPage] = useState(0);
  const wasAiOpen = useRef(false),
    aiOpenedAt = useRef("");
  const heading = useRef<HTMLHeadingElement>(null),
    core = useRef<HTMLButtonElement>(null),
    stage = useRef<HTMLDivElement>(null),
    previous = useRef<string[]>([]);
  const active = navigation.depth > 0 || aiOpen;
  useEffect(() => {
    const media = window.matchMedia(
      "(orientation: landscape) and (max-height: 560px)",
    );
    const change = () => setCompactLandscape(media.matches);
    change();
    media.addEventListener("change", change);
    return () => media.removeEventListener("change", change);
  }, []);
  useEffect(() => {
    setOrbitPage(0);
  }, [navigation.path.join("/"), compactLandscape]);
  useEffect(() => {
    const key = navigation.path.join("/");
    let frame: number | undefined;
    if (aiOpen) {
      aiOpenedAt.current = key;
      frame = requestAnimationFrame(() =>
        heading.current?.focus({ preventScroll: fixedClientRing }),
      );
    } else if (wasAiOpen.current && aiOpenedAt.current === key)
      frame = requestAnimationFrame(() =>
        core.current?.focus({ preventScroll: fixedClientRing }),
      );
    wasAiOpen.current = aiOpen;
    return () => {
      if (frame !== undefined) cancelAnimationFrame(frame);
    };
  }, [aiOpen, navigation.path.join("/")]);
  useEffect(() => {
    const before = previous.current,
      after = navigation.path;
    previous.current = [...after];
    setAiOpen(false);
    const frame = requestAnimationFrame(() => {
      if (fixedClientRing && stage.current) stage.current.scrollTop = 0;
      if (after.length < before.length) {
        const button = stage.current?.querySelector<HTMLButtonElement>(
          `[data-orbit="${before[after.length]}"]`,
        );
        (button ?? core.current)?.focus({ preventScroll: fixedClientRing });
      } else if (after.length)
        heading.current?.focus({ preventScroll: fixedClientRing });
    });
    return () => cancelAnimationFrame(frame);
  }, [navigation.path.join("/")]);
  function orbitKey(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const buttons = Array.from(
      stage.current?.querySelectorAll<HTMLButtonElement>(
        ".orbit-node:not(:disabled)",
      ) ?? [],
    );
    const current = event.currentTarget;
    const at = buttons.indexOf(current);
    if (
      [
        "ArrowRight",
        "ArrowDown",
        "ArrowLeft",
        "ArrowUp",
        "Home",
        "End",
      ].includes(event.key)
    ) {
      event.preventDefault();
      const next =
        event.key === "Home"
          ? 0
          : event.key === "End"
            ? buttons.length - 1
            : (at +
                (["ArrowLeft", "ArrowUp"].includes(event.key) ? -1 : 1) +
                buttons.length) %
              buttons.length;
      buttons[next]?.focus();
    }
  }
  const rootOrbits = navigation.trail[0]?.children ?? [],
    contextualOrbits = navigation.orbits.filter(
      (item) => !rootOrbits.some((root) => root.id === item.id),
    );
  const page = pageOrbits(
      fixedClientRing
        ? rootOrbits.filter(item => !visibleOrbitIds || visibleOrbitIds.includes(item.id))
        : navigation.orbits,
      orbitPage,
      compactLandscape && !fixedClientRing,
    ),
    pages = page.pages;
  const visibleOrbits =
    pages > 1
      ? [
          ...page.nodes,
          {
            id: "__more",
            label: ["Más", "More"] as const,
            icon: "plus",
            tone: "gold" as const,
            children: undefined,
            disabled: false,
          },
        ]
      : page.nodes;
  const dynamicClient = fixedClientRing && visibleOrbitIds !== undefined;
  const singleAccess = audience === "staff" && !active &&
    rootOrbits.some(item => item.id === "login");
  const layout = clientOrbitLayout(visibleOrbits.length);
  return (
    <main
      ref={shell}
      className={`orbital-shell ${active ? "workspace-open" : "at-core"}`}
      data-audience={audience}
      data-fixed-orbits={fixedClientRing ? "true" : undefined}
      data-dynamic-orbits={dynamicClient ? "true" : undefined}
      data-orbit-count={dynamicClient ? visibleOrbits.length : undefined}
      data-view={audience === "staff" ? navigation.node.id : undefined}
      data-staff-entry={
        audience === "staff" && rootOrbits.some((item) => item.id === "login")
          ? "true"
          : undefined
      }
      data-staff-leaf={
        audience === "staff" &&
        !navigation.node.children?.some((item) => !item.disabled)
          ? "true"
          : undefined
      }
      data-keyboard-open={
        keyboardOpen ? "true" : undefined
      }
      data-floating-navigation={active ? "true" : undefined}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          if (aiOpen) setAiOpen(false);
          else navigation.back();
        }
      }}
    >
      {toolbar && (
        <div className="depth-bar">
          <div className="shell-toolbar">{toolbar}</div>
        </div>
      )}
      <div ref={stage} className="orbital-stage" data-depth={navigation.depth}
        style={dynamicClient ? { "--ring-content-height": layout.height, "--ring-origin-y": layout.originY } as CSSProperties : undefined}>
        <div className="orbital-constellation">
          <div className="orbit-guides" aria-hidden="true">
            <span />
            <span />
            <span />
          </div>
          {!singleAccess && <button
            ref={core}
            className="go-core"
            aria-label={
              audience === "staff"
                ? rootOrbits.some((item) => item.id === "login")
                  ? lang === "es"
                    ? "GO Imprimir · Acceso"
                    : "GO Print · Sign in"
                  : lang === "es"
                    ? "GO Imprimir · Pedidos"
                    : "GO Print · Orders"
                : onNewOrder
                  ? lang === "es"
                    ? "GO · Nuevo pedido. Mantén pulsado para IA sin conectar"
                    : "GO · New order. Hold for offline AI"
                  : lang === "es"
                    ? "Núcleo GO Imprimir · IA sin conectar"
                    : "GO Print core · AI not connected"
            }
            aria-expanded={audience === "client" ? aiOpen : undefined}
            onPointerDown={(event) => {
              if (!onNewOrder || event.button !== 0 || busy) return;
              longPress.current = false;
              pressTimer.current = setTimeout(() => {
                longPress.current = true;
                setAiOpen(true);
              }, 510);
            }}
            onPointerUp={() => {
              if (pressTimer.current) clearTimeout(pressTimer.current);
            }}
            onPointerCancel={() => {
              if (pressTimer.current) clearTimeout(pressTimer.current);
              longPress.current = true;
            }}
            onPointerLeave={() => {
              if (pressTimer.current) clearTimeout(pressTimer.current);
            }}
            onContextMenu={(event) => {
              if (onNewOrder) event.preventDefault();
            }}
            onKeyDown={(event) => {
              if (onNewOrder && event.key === "Enter" && event.shiftKey) {
                event.preventDefault();
                setAiOpen(true);
              }
            }}
            onClick={() => {
              if (busy) return;
              if (audience === "staff") {
                onProfessionalAction?.();
                return;
              }
              if (onNewOrder) {
                if (longPress.current) {
                  longPress.current = false;
                  return;
                }
                setAiOpen(false);
                onNewOrder();
              } else setAiOpen((value) => !value);
            }}
          >
            <span className="core-glint" />
            <span className="core-go">GO</span>
            <span className="core-name">
              {audience === "client"
                ? lang === "es"
                  ? "IMPRIMIR"
                  : "PRINT"
                : lang === "es"
                  ? "IMPRIMIR"
                  : "PRINT"}
            </span>
          </button>}
          <nav
            className="orbit-ring"
            aria-label={lang === "es" ? "Órbitas manuales" : "Manual orbits"}
          >
            {visibleOrbits.map((item, index) => {
              const enabledOrbits = visibleOrbits.filter(o => !o.disabled);
              const position = item.disabled ? index : enabledOrbits.indexOf(item);
              const angle =
                  -Math.PI / 2 +
                  (active && !fixedClientRing
                    ? Math.PI / Math.max(1, enabledOrbits.length)
                    : 0) +
                  (position * 2 * Math.PI) / Math.max(1, enabledOrbits.length),
                ox = Math.cos(angle),
                oy = Math.sin(angle);
              // Keep desktop satellites outside the central work rectangle; portrait keeps the ellipse.
              const style = {
                "--ox": ox,
                "--oy": oy,
                "--wx": Math.abs(ox) > 0.75 ? Math.sign(ox) : ox,
                "--wy": Math.abs(ox) > 0.75 ? oy : Math.sign(oy),
                "--orbit-index": index,
              } as CSSProperties;
              return (
                <button
                  key={item.id}
                  data-orbit={item.id}
                  hidden={
                    audience === "staff" && item.disabled ? true : undefined
                  }
                  className={`orbit-node tone-${item.tone} ${(fixedClientRing ? navigation.path[0] === item.id : navigation.node.id === item.id) ? "selected" : ""}`}
                  style={style}
                  aria-current={
                    (
                      fixedClientRing
                        ? navigation.path[0] === item.id
                        : navigation.node.id === item.id
                    )
                      ? "page"
                      : undefined
                  }
                  aria-label={
                    item.id === "__more"
                      ? `${lang === "es" ? "Más órbitas" : "More orbits"} · ${(orbitPage % pages) + 1}/${pages}`
                      : item.label[lang === "es" ? 0 : 1]
                  }
                  aria-expanded={
                    item.children?.length
                      ? navigation.path.includes(item.id)
                      : undefined
                  }
                  disabled={item.disabled || busy}
                  onKeyDown={(event) => orbitKey(event, index)}
                  onClick={() => {
                    if (item.id === "__more") {
                      setOrbitPage((value) => (value + 1) % pages);
                      return;
                    }
                    setAiOpen(false);
                    if (onOrbitAction?.(item.id)) return;
                    if (fixedClientRing) navigation.jump([item.id]);
                    else navigation.open(item.id);
                  }}
                >
                  <span className="orbit-disc">
                    {audience === "client" ? (
                      <span className="orbit-label">
                        {item.label[lang === "es" ? 0 : 1]}
                      </span>
                    ) : (
                      <OrbitIcon name={item.icon} />
                    )}
                  </span>
                  {audience !== "client" && (
                    <span className="orbit-label">
                      {item.label[lang === "es" ? 0 : 1]}
                      {item.id === "__more"
                        ? ` · ${(orbitPage % pages) + 1}/${pages}`
                        : ""}
                    </span>
                  )}
                  {audience !== "client" && item.children?.length ? (
                    <span className="orbit-depth-dot" aria-hidden="true" />
                  ) : null}
                </button>
              );
            })}
          </nav>
        </div>
        {active ? (
          <section
            className="work-window"
            aria-label={
              aiOpen ? (lang === "es" ? "Espacio IA" : "AI workspace") : title
            }
          >
            <header className="work-header">
              <div>
                <span className="workspace-eyebrow">
                  {aiOpen
                    ? "GO · IA"
                    : lang === "es"
                      ? "ESPACIO DE TRABAJO"
                      : "WORKSPACE"}
                </span>
                <h1 ref={heading} tabIndex={-1}>
                  {aiOpen ? "GO Imprimir" : title}
                </h1>
                {!aiOpen && subtitle && <p>{subtitle}</p>}
              </div>
              {busy && (
                <span className="busy-chip" role="status">
                  {lang === "es" ? "Procesando…" : "Working…"}
                </span>
              )}
            </header>
            <div className="work-body" tabIndex={0}>
              {notice}
              {aiOpen ? (
                <AiWorkspace
                  floatingReturn
                  compact={audience === "client"}
                  lang={lang}
                  audience={audience}
                  draft={aiDraft}
                  onDraft={setAiDraft}
                  onClose={() => {
                    setAiOpen(false);
                    if (audience !== "client") onContinueManually?.();
                  }}
                />
              ) : (
                <>
                  {fixedClientRing &&
                    !unifiedOrder &&
                    contextualOrbits.length > 0 && (
                      <nav
                        className="client-depth-actions"
                        aria-label={
                          lang === "es"
                            ? "Opciones de esta función"
                            : "Options for this function"
                        }
                      >
                        {contextualOrbits.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            disabled={busy || item.disabled}
                            aria-current={
                              navigation.node.id === item.id
                                ? "page"
                                : undefined
                            }
                            onClick={() => navigation.open(item.id)}
                          >
                            {item.label[lang === "es" ? 0 : 1]}
                          </button>
                        ))}
                      </nav>
                    )}
                  {children}
                </>
              )}
            </div>
          </section>
        ) : (
          <div className="core-context">
            <div className="root-summary">
              {notice}
              {children}
            </div>
          </div>
        )}
      </div>
      <FloatingNavigation
        lang={lang} audience={audience} depth={navigation.depth} overlayOpen={aiOpen}
        onBack={() => aiOpen ? setAiOpen(false) : navigation.back()}
        onHome={() => { setAiOpen(false); navigation.home(); }}
      />
    </main>
  );
}
