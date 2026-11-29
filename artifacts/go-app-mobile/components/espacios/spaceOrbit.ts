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

/** Full-size GO landing orbit. Fit the eight touch circles before choosing their radius. */
export function spaceOrbitLayout(width: number, height: number) {
  const diameter = Math.min(94, Math.max(64, width * 0.235));
  const radius = Math.min(145, Math.max(78, (width - diameter - 24) / 2));
  const goDiameter = Math.min(116, Math.max(86, width * 0.28));
  const centerX = width / 2;
  const centerY = radius + diameter / 2 + Math.min(26, Math.max(12, height * 0.035));
  const minHeight = 2 * radius + diameter + 58;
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
