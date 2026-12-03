export type SpaceNavigationAction = 'videos' | 'visit' | 'incidents' | 'capture' | 'plan';
type Context = { spaceId: string; name: string; open(action: SpaceNavigationAction): Promise<void> };
const contexts = new Map<string, Context>();
export function registerSpaceNavigation(userId: string, context: Context) {
  contexts.set(userId, context);
  return () => { if (contexts.get(userId) === context) contexts.delete(userId); };
}
/** Local navigation only, inside the existing GO assistant. No private data sent to a new service. */
export function spaceNavigationRequest(userId: string, text: string) {
  const context = contexts.get(userId); if (!context) return null;
  const normalized = text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const action: SpaceNavigationAction | null = /\b(video|videos)\b/.test(normalized) && !/grabar|capturar/.test(normalized) ? 'videos'
    : /reconstruccion|visitar|modelo/.test(normalized) ? 'visit'
      : /incidencia|incidencias|averia/.test(normalized) ? 'incidents'
        : /grabar|capturar/.test(normalized) ? 'capture' : /\bplano\b/.test(normalized) ? 'plan' : null;
  if (!action || !/abre|abrir|muestra|ver|ensena|quiero|grabar|capturar|visitar/.test(normalized)) return null;
  const labels = { videos: 'Vídeos', visit: 'Visitar espacio', incidents: 'Incidencias', capture: 'Capturar espacio', plan: 'Planos' };
  return { spaceId: context.spaceId, action, label: `${labels[action]} · ${context.name}` };
}
export async function executeSpaceNavigation(userId: string, request: NonNullable<ReturnType<typeof spaceNavigationRequest>>) {
  const context = contexts.get(userId);
  if (!context || context.spaceId !== request.spaceId) throw Error('El espacio cambió. Vuelve a abrir GO IA desde el espacio que necesitas.');
  await context.open(request.action);
}
