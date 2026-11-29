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

export const spaceOrbitRadius = (width: number) => Math.max(80, Math.min(112, (width - 76) / 2));

/** Eight equal stations around GO; distances scale with usable width. */
export function spaceOrbitPositions(width: number) {
  const radius = spaceOrbitRadius(width);
  const centerX = width / 2, centerY = radius + 42;
  return SPACE_ORBIT_ACTIONS.map((action, index) => {
    const angle = -Math.PI / 2 + index * Math.PI / 4;
    return { ...action, x: centerX + Math.cos(angle) * radius,
      y: centerY + Math.sin(angle) * radius };
  });
}
