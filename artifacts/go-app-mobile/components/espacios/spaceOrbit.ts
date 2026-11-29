export const SPACE_ORBIT_ACTIONS = [
  { id: "home", label: "Espacios", icon: "home" },
  { id: "plan", label: "Planos", icon: "map" },
  { id: "photos", label: "Visitas", icon: "image" },
  { id: "incidents", label: "Incidencias", icon: "alert-circle" },
  { id: "calendar", label: "Calendario", icon: "calendar" },
  { id: "documents", label: "Documentos", icon: "file-text" },
  { id: "notices", label: "Avisos", icon: "bell" },
  { id: "admin", label: "Gestión", icon: "settings" },
] as const;

export type SpaceOrbitAction = typeof SPACE_ORBIT_ACTIONS[number]["id"];
export type SpaceViewMode = "landing" | "spaces" | "plans" | "model" | "plan" | "photos";

export function spaceActionView(action: SpaceOrbitAction): SpaceViewMode | null {
  if (action === "home") return "spaces";
  if (action === "plan") return "plans";
  if (action === "photos") return "photos";
  return null;
}

export const spaceBackView = (current: SpaceViewMode) => current === "landing" ? "go" : "landing";

// Keep the full orbit at the safe-area floor; floating controls may share its edge.
export const SPACE_LANDING_BOTTOM_PADDING = 0;
export const spaceLandingNavInset = (width: number) => Math.min(12, Math.max(0, (width - 320) / 6));

/** Full-size GO landing orbit. Fit the eight touch circles before choosing their radius. */
export function spaceOrbitLayout(width: number, height: number) {
  const diameter = Math.min(94, Math.max(64, width * 0.235));
  const radius = Math.min(145, Math.max(78, (width - diameter - 24) / 2));
  // Match GO Compras' prominent centre while retaining eight points of clear orbit access.
  const goDiameter = Math.min(174, width * 0.43, 2 * (radius - diameter / 2 - 8));
  const centerX = width / 2;
  // Keep the complete orbit at the bottom of the scrollable area.
  const bottomInset = 16;
  const minHeight = 2 * radius + diameter + bottomInset + 16;
  const centerY = Math.max(minHeight, height) - radius - diameter / 2 - bottomInset;
  return { diameter, radius, goDiameter, centerX, centerY, minHeight };
}

export function spaceOrbitPositions(width: number, height = 600) {
  const { radius, centerX, centerY } = spaceOrbitLayout(width, height);
  return SPACE_ORBIT_ACTIONS.map((action, index) => {
    const angle = -Math.PI / 2 + index * Math.PI / 4;
    return { ...action, x: centerX + Math.cos(angle) * radius,
      y: centerY + Math.sin(angle) * radius };
  });
}
