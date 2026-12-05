export type ToolsPreferences = {
  size: "compacto" | "estandar" | "grande";
  hand: "left" | "center" | "right";
  guidance: number;
  view: "dia" | "semana" | "mes_lineal";
  appearance: "claro" | "oscuro" | "mixto";
  density: "auto" | "1h" | "30min" | "15min";
  hours: boolean;
};

type Changes = Partial<ToolsPreferences>;
const fields: Record<keyof ToolsPreferences, string> = {
  size: "Tamaño de interfaz", hand: "Lateralidad", guidance: "Nivel de guía",
  view: "Vista del calendario", appearance: "Apariencia del calendario",
  density: "Intervalo del calendario", hours: "Horas del calendario",
};
const preferenceKeys = Object.keys(fields) as (keyof ToolsPreferences)[];
const queryFields: Record<string, keyof ToolsPreferences> = {
  "tamano de interfaz": "size", "tamano de la interfaz": "size", lateralidad: "hand", "posicion de go": "hand",
  "nivel de guia": "guidance", "vista del calendario": "view", "apariencia del calendario": "appearance",
  "intervalo del calendario": "density", "horas del calendario": "hours",
};

function normalize(text: string) {
  return text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[¡!¿?.]/g, "").trim().replace(/\s+/g, " ");
}

function format(preferences: Changes) {
  return preferenceKeys.flatMap(key => {
    const value = preferences[key];
    if (value === undefined) return [];
    const names: Record<string, string> = {
      left: "zurdo", center: "centrado", right: "diestro", estandar: "estándar", dia: "día", mes_lineal: "mes lineal",
      auto: "automático", "1h": "1 hora", "30min": "30 minutos", "15min": "15 minutos",
      true: "visibles", false: "ocultas",
    };
    return [fields[key] + ": " + (names[String(value)] ?? value)];
  }).join(". ");
}

function preferenceChange(part: string): Changes | undefined {
  const request = part.replace(/^(?:por favor |quiero |puedes |me puedes )/, "")
    .replace(/^(?:pon|ajusta|cambia|configura|activa|deja|establece|usa) (?:el |la |los |las |un )?/, "")
    .replace(/^(?:el |la |los |las )/, "").replace(/ por favor$/, "");
  const size = /^(?:tamano (?:de (?:la )?interfaz )?|interfaz )(?:a |en )?(grande|compact[oa]|estandar)$/.exec(request);
  if (size) return { size: size[1].startsWith("compact") ? "compacto" : size[1] as ToolsPreferences["size"] };
  const hand = /^(?:modo |lateralidad (?:a |en )?)?(zurdo|diestro)$/.exec(request);
  if (hand) return { hand: hand[1] === "zurdo" ? "left" : "right" };
  if (/^(?:posicion (?:de go )?(?:al? |en )?centro|go (?:centrado|al centro|en el centro)|lateralidad (?:en )?centro)$/.test(request)) return { hand: "center" };
  const guide = /^(?:nivel de )?guia (?:al? |en )?([1-9]|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve)$/.exec(request);
  if (guide) {
    const words = ["uno", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve"];
    return { guidance: Number(guide[1]) || words.indexOf(guide[1]) + 1 };
  }
  const view = /^(?:(?:vista (?:del calendario )?|calendario )(?:a |en |por )?)(diaria|diario|dia|semanal|semana|mensual|mes|mes lineal)(?: (?:del|del mi) calendario)?$/.exec(request);
  if (view) return { view: /^dia/.test(view[1]) ? "dia" : /^semana/.test(view[1]) ? "semana" : "mes_lineal" };
  if (/^(?:vision nocturna|modo nocturno|modo oscuro)$/.test(request)) return { appearance: "oscuro" };
  const appearance = /^(?:apariencia (?:del calendario )?|calendario )(?:a |en |modo )?(claro|oscuro|mixto)$/.exec(request);
  if (appearance) return { appearance: appearance[1] as ToolsPreferences["appearance"] };
  const density = /^(?:(?:densidad|intervalo)(?: del calendario)? (?:a |en )?(?:cada )?|calendario cada )(auto(?:matico)?|1 ?h|1 hora|una hora|30 ?min(?:utos)?|treinta minutos|15 ?min(?:utos)?|quince minutos)$/.exec(request);
  if (density) {
    const value = density[1];
    return { density: value.startsWith("auto") ? "auto" : /^(30|treinta)/.test(value) ? "30min" : /^(15|quince)/.test(value) ? "15min" : "1h" };
  }
  const hours = /^(muestra|oculta) (?:las )?horas(?: del calendario)?$/.exec(request);
  if (hours) return { hours: hours[1] === "muestra" };
}

export function createToolsConversation(port: {
  authorize: () => Promise<boolean>;
  read: () => ToolsPreferences;
  save: (previous: ToolsPreferences, changes: Changes, active: () => boolean) => Promise<boolean>;
}) {
  let pending: { before: ToolsPreferences; changes: Changes } | undefined;
  let revision = 0;
  const reset = () => { pending = undefined; revision++; };

  async function run(text: string, signal?: AbortSignal): Promise<string | null> {
    const command = normalize(text);
    const previous = pending;
    reset();
    const epoch = revision;
    const active = () => !signal?.aborted && epoch === revision;
    const confirm = /^(?:confirmo|confirmar) (?:los )?(?:ajustes|cambios de herramientas)$/.test(command);
    const cancel = /^(?:cancela|cancelo|cancelar) (?:los )?(?:ajustes|cambios de herramientas)$/.test(command)
      || (!!previous && /^(?:cancela|cancelo|cancelar|no|dejalo)$/.test(command));
    const repeat = !!previous && /^(?:si|confirmo|vale|de acuerdo|confirmar)$/.test(command);
    const query = /^(?:consulta|muestra|dime|que|cuales son|como tengo|lee)(?: (?:mis|los|mi|el|la))? (?:ajustes(?: de herramientas)?|preferencias(?: de herramientas)?|herramientas)$/.test(command);
    const term = /^(?:consulta|dime|como esta|cual es) (?:mi |el |la |las )?(.+)$/.exec(command)?.[1];
    const field = term && Object.hasOwn(queryFields, term) ? queryFields[term] : undefined;
    const parts = command.replace(/^en herramientas[,: ]+/, "").split(/\s*(?:[,;]|\by\b)\s*/);
    const parsed = parts.map(preferenceChange);
    const targeted = /\b(?:ajustes de herramientas|nivel de guia|modo (?:zurdo|diestro|oscuro|nocturno)|lateralidad|vision nocturna|(?:tamano|interfaz) (?:de |a |en |grande|estandar|compact)|(?:densidad|intervalo) del calendario|(?:apariencia|vista) del calendario)\b/.test(command);
    if (!confirm && !cancel && !repeat && !query && !field && !targeted && !parsed.some(Boolean)) return null;

    let authorized = false;
    try { authorized = await port.authorize(); } catch {}
    if (!active()) return null;
    if (!authorized) return "No se pudo verificar el acceso ADMIN a Herramientas.";
    if (cancel) return "Cambios de Herramientas cancelados.";
    if (query) return format(port.read()) + ".";
    if (field) return format({ [field]: port.read()[field] }) + ".";
    if (repeat && previous) {
      pending = previous;
      return format(previous.changes) + '. Di «confirmo los ajustes» para guardar o «cancela los ajustes».';
    }
    if (confirm) {
      if (!previous) return "No hay ajustes pendientes de confirmar.";
      if (preferenceKeys.some(key => previous.changes[key] !== undefined && port.read()[key] !== previous.before[key]))
        return "Los ajustes cambiaron mientras los revisabas. Vuelve a pedir los cambios.";
      try {
        if (await port.save(previous.before, previous.changes, active))
          return "Ajustes guardados. " + format(previous.changes) + ".";
        return "Los ajustes cambiaron mientras los revisabas o se cerró la sesión. Vuelve a pedir los cambios.";
      } catch {
        return "No se pudo verificar el guardado. Revisa los valores en Herramientas antes de intentarlo de nuevo.";
      }
    }
    if (parsed.some(item => !item)) {
      return "No pude preparar todos esos ajustes. Puedes pedir tamaño, lateralidad, guía o vista, apariencia, intervalo y horas del calendario.";
    }
    const assignments = parsed.flatMap(item => Object.entries(item ?? {}));
    const changes: Changes = Object.assign({}, ...parsed);
    if (assignments.some(([key, value]) => changes[key as keyof Changes] !== value))
      return "Indicaste dos valores para el mismo ajuste. Elige uno y vuelve a pedirlo.";
    pending = { before: port.read(), changes };
    return format(changes) + '. Di «confirmo los ajustes» para guardar o «cancela los ajustes».';
  }
  return { run, reset };
}

export function toolPreferenceEntries(changes: Changes): [string, string][] {
  const entries: [string, string][] = [];
  if (changes.size !== undefined) entries.push(["go_ui_scale_v1", changes.size]);
  if (changes.hand !== undefined && changes.hand !== "center") entries.push(["go_handedness_v1", changes.hand]);
  if (changes.guidance !== undefined) entries.push(["go_guidance_level_v1", String(changes.guidance)]);
  if (changes.view !== undefined) entries.push(["cal_view", changes.view], ["go_cal_view_mode_v1", changes.view]);
  if (changes.appearance !== undefined) entries.push(["cal_day_night_mode_v1", changes.appearance]);
  if (changes.density !== undefined) entries.push(["cal_density", changes.density], ["go_cal_density_v1", changes.density]);
  if (changes.hours !== undefined) entries.push(["cal_show_hours", String(changes.hours)], ["go_cal_show_hours_v1", String(changes.hours)]);
  return entries;
}

type Storage = {
  multiGet: (keys: string[]) => Promise<readonly (readonly [string, string | null])[]>;
  multiSet: (values: [string, string][]) => Promise<void>;
  multiRemove: (keys: string[]) => Promise<void>;
};

export async function persistToolPreferences(storage: Storage, entries: [string, string][], active: () => boolean): Promise<boolean> {
  const keys = entries.map(([key]) => key);
  const old = new Map(await storage.multiGet(keys));
  if (!active()) return false;
  const rollback = async () => {
    const written = new Map(await storage.multiGet(keys));
    const ours = entries.filter(([key, value]) => written.get(key) === value && old.get(key) !== value);
    const restore: [string, string][] = [];
    const remove: string[] = [];
    for (const [key] of ours) {
      const value = old.get(key);
      if (value == null) remove.push(key);
      else restore.push([key, value]);
    }
    if (restore.length) await storage.multiSet(restore);
    if (remove.length) await storage.multiRemove(remove);
  };
  let stillActive: boolean;
  try {
    await storage.multiSet(entries);
    const actual = new Map(await storage.multiGet(keys));
    if (entries.some(([key, value]) => actual.get(key) !== value)) throw Error("Preferencias incompletas");
    stillActive = active();
  } catch (error) {
    await rollback();
    throw error;
  }
  if (!stillActive) await rollback();
  return stillActive;
}
