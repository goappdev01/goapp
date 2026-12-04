/** Same status semantics in cards, SVG plans and Three.js markers. */
export function incidentPresentation(status: string) {
  if (status === 'resuelta') return { color: '#15945b', label: 'Solucionada', numeric: 0x15945b };
  if (status === 'asignada' || status === 'en_proceso') return { color: '#e4a300', label: 'Gestión iniciada', numeric: 0xe4a300 };
  return { color: '#d52f40', label: 'Pendiente de gestionar', numeric: 0xd52f40 };
}

/** Visual diameter/radius only; recorded anchors never change. */
export const INCIDENT_MARKER_SCALE = 1.15;
