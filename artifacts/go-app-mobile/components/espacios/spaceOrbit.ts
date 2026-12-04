export const SPACE_ORBIT_ACTIONS = [
  { id: "visit", label: "Visitar espacio", icon: "aperture" },
  { id: "capture", label: "Capturar espacio", icon: "video" },
  { id: "videos", label: "Vídeos", icon: "film" },
  { id: "plan", label: "Planos", icon: "map" },
  { id: "incidents", label: "Incidencias / Soluciones", icon: "alert-circle" },
  { id: "photos", label: "Fotografías", icon: "image" },
  { id: "documents", label: "Documentos", icon: "file-text" },
  { id: "calendar", label: "Calendario", icon: "calendar" },
] as const;

export const SPACE_CAPTURE_ORBIT_ACTIONS = [
  { id: "guided", label: "Captura guiada", icon: "video" },
  { id: "record", label: "Grabar vídeo", icon: "camera" },
] as const;

/** Labels are deliberate whole-word lines, never an arbitrary wrap inside a word. */
export const spaceOrbitLabelLines = (label: string) =>
  label.includes(" / ")
    ? [label.split(" / ")[0], "/ " + label.split(" / ").slice(1).join(" / ")]
    : label
        .trim()
        .split(/\s+/)
        .reduce<string[]>((lines, word) => {
          if (/^[yeou]$/i.test(word) && lines.length)
            lines[lines.length - 1] += " " + word;
          else lines.push(word);
          return lines;
        }, []);

export type SpaceOrbitAction = (typeof SPACE_ORBIT_ACTIONS)[number]["id"];
export type SpaceViewMode =
  "landing" | "spaces" | "plans" | "model" | "plan" | "photos";

export function spaceActionView(
  action: SpaceOrbitAction,
): SpaceViewMode | null {
  if (action === "plan") return "plans";
  if (action === "photos") return "photos";
  return null;
}

export const spaceBackView = (current: SpaceViewMode) =>
  current === "landing" ? "go" : "landing";

// Keep the full orbit at the safe-area floor; floating controls may share its edge.
export const SPACE_LANDING_BOTTOM_PADDING = 0;
export const spaceLandingNavInset = (width: number) =>
  Math.min(12, Math.max(0, (width - 320) / 6));
export const SPACE_CAPTURE_NAV_CLEARANCE = 152;

/** Full-size GO landing orbit. Fit the eight touch circles before choosing their radius. */
export function spaceOrbitLayout(width: number, height: number) {
  // Eight equally spaced circles: neighbour distance = 2r·sin(π/8).
  // Fit their diameter and a 6px gap within the width, never stretch the orbit.
  const sine = Math.sin(Math.PI / 8);
  const diameter = Math.min(
    112,
    Math.max(64, (sine * (width - 8) - 6) / (1 + sine)),
  );
  const radius = Math.min(169, Math.max(78, (width - diameter - 8) / 2));
  // Match GO Compras' prominent centre while retaining eight points of clear orbit access.
  const goDiameter = Math.min(
    196,
    width * 0.46,
    2 * (radius - diameter / 2 - 2),
  );
  const centerX = width / 2;
  // Keep the complete orbit at the bottom of the scrollable area.
  // Floating controls occupy a lateral patch, never a full-width exclusion band.
  const bottomInset = 16;
  const minHeight = 2 * radius + diameter + bottomInset + 16;
  const centerY =
    Math.max(minHeight, height) - radius - diameter / 2 - bottomInset;
  return { diameter, radius, goDiameter, centerX, centerY, minHeight };
}

export function spaceOrbitPositions(width: number, height = 600) {
  const { radius, centerX, centerY } = spaceOrbitLayout(width, height);
  return SPACE_ORBIT_ACTIONS.map((action, index) => {
    const angle = -Math.PI / 2 + (index * Math.PI) / 4;
    return {
      ...action,
      x: centerX + Math.cos(angle) * radius,
      y: centerY + Math.sin(angle) * radius,
    };
  });
}

/** Two capture actions. Video management has its own main destination. */
export function spaceCaptureOrbitLayout(width: number) {
  const diameter = Math.min(106, Math.max(64, width * 0.25));
  const radius = Math.min(145, Math.max(84, (width - diameter - 12) / 2));
  const goDiameter = Math.min(
    184,
    width * 0.44,
    2 * (radius - diameter / 2 - 8),
  );
  const centerX = width / 2;
  const centerY = radius + diameter / 2 + 8;
  return {
    diameter,
    radius,
    goDiameter,
    centerX,
    centerY,
    minHeight: 2 * radius + diameter + 16,
  };
}

export function spaceCaptureOrbitPositions(
  width: number,
  count: number = SPACE_CAPTURE_ORBIT_ACTIONS.length,
) {
  const layout = spaceCaptureOrbitLayout(width);
  return SPACE_CAPTURE_ORBIT_ACTIONS.slice(0, count).map((action, index) => {
    const angle = -Math.PI / 2 + (index * 2 * Math.PI) / count;
    return {
      ...action,
      x: layout.centerX + Math.cos(angle) * layout.radius,
      y: layout.centerY + Math.sin(angle) * layout.radius,
    };
  });
}

/** Compact circle for contextual actions. Existing landing/capture geometry stays unchanged. */
export function spaceContextOrbitLayout(width: number, count: number) {
  // The contextual wheel alone uses the full viewport; its previous inset was 16px per side.
  const referenceWidth = Math.max(1, width - 32);
  const baseDiameter = Math.min(80, Math.max(58, referenceWidth * 0.21));
  const baseRadius = Math.min(
    115,
    Math.max(86, (referenceWidth - baseDiameter - 16) / 2),
  );
  const baseGo = Math.min(96, 2 * (baseRadius - baseDiameter / 2 - 5));
  const scale = Math.min(
    1.2,
    Math.max(1, width - 16) / (2 * baseRadius + baseDiameter),
  );
  const diameter = baseDiameter * scale,
    radius = baseRadius * scale,
    goDiameter = baseGo * scale;
  return {
    diameter,
    radius,
    goDiameter,
    scale,
    centerX: width / 2,
    centerY: radius + diameter / 2 + 8 * scale,
    minHeight: (2 * baseRadius + baseDiameter + 16) * scale,
  };
}
/** Count-aware circular layout for the sector and area menus. Existing wheels stay unchanged. */
export function spaceSectorOrbitLayout(
  width: number,
  height: number,
  count: number,
  hand: "left" | "right" = "right",
  navigationBottomOffset = 48,
) {
  const n = Math.max(1, count),
    usable = Math.max(260, Math.min(width, 620) - 24),
    sine = Math.sin(Math.PI / Math.max(3, n));
  const diameter = Math.min(
    n >= 8 ? 112 : Math.min(112, usable * 0.27),
    Math.max(58, (sine * (usable - 8) - 8) / (1 + sine)),
  );
  const radius = (usable - diameter - 8) / 2,
    goDiameter = Math.max(
      48,
      Math.min(192, diameter * 1.7, 2 * (radius - diameter / 2 - 8)),
    );
  const minHeight = 2 * radius + diameter + 64,
    stageHeight = Math.max(height, minHeight);
  const centerX = width / 2 + (hand === "left" ? 8 : -8),
    baseY = stageHeight - radius - diameter / 2 - 8;
  const obstacle = {
    x: hand === "left" ? 8 : width - 72,
    y: stageHeight + navigationBottomOffset - 148,
    width: 64,
    height: 138,
  };
  const intersect = (x: number, y: number) => {
    const dx =
        x - Math.max(obstacle.x, Math.min(x, obstacle.x + obstacle.width)),
      dy = y - Math.max(obstacle.y, Math.min(y, obstacle.y + obstacle.height));
    return Math.max(0, diameter / 2 + 4 - Math.hypot(dx, dy));
  };
  let best: {
    centerY: number;
    rotation: number;
    score: number;
    positions: { x: number; y: number }[];
  } | null = null;
  outer: for (const rise of [0, 8, 16, 24, 32, 40, 48])
    for (const degrees of [0, 4, -4, 8, -8, 12, -12, 16, -16, 20]) {
      const centerY = baseY - rise,
        rotation = (degrees * Math.PI) / 180;
      const positions = Array.from({ length: count }, (_, i) => {
        const a = -Math.PI / 2 + rotation + (i * 2 * Math.PI) / n;
        return {
          x: centerX + (hand === "left" ? -1 : 1) * Math.cos(a) * radius,
          y: centerY + Math.sin(a) * radius,
        };
      });
      const bounds = positions.some(
        (p) =>
          p.x - diameter / 2 < 2 ||
          p.x + diameter / 2 > width - 2 ||
          p.y - diameter / 2 < 2 ||
          p.y + diameter / 2 > stageHeight - 2,
      );
      if (bounds) continue;
      const score = positions.reduce((sum, p) => sum + intersect(p.x, p.y), 0);
      if (!best || score < best.score)
        best = { centerY, rotation, score, positions };
      if (score === 0) break outer;
    }
  return {
    diameter,
    radius,
    goDiameter,
    centerX,
    centerY: best?.centerY ?? baseY,
    minHeight,
    stageHeight,
    scale: 1,
    positions: best?.positions ?? [],
    navigationOverlap: best?.score ?? 0,
  };
}
