import type { BusinessConfig } from "@/contexts/GoBusinessConfigContext";

/** Merge server identities without overwriting edits made during a sync.
 * Labels only locate an old draft inside the already selected business. */
export function mergeBusinessConfigIdentities(current: BusinessConfig, before: BusinessConfig, linked: BusinessConfig): BusinessConfig {
  if (current.businessId !== before.businessId || linked.businessId !== before.businessId)
    throw new Error("La empresa seleccionada ha cambiado.");
  const services = current.services.map(service => {
    const old = before.services.find(row => service.id ? row.id === service.id : row.name === service.name);
    const saved = old && linked.services.find(row => old.id ? row.id === old.id || row.name === old.name : row.name === old.name);
    return saved?.id ? { ...service, id: saved.id } : service;
  });
  const staffSchedules = { ...current.staffSchedules };
  const plantillaItems = current.plantillaItems.map(item => {
    const old = before.plantillaItems.find(row => row.id === item.id);
    const saved = linked.plantillaItems.find(row => row.id === item.id);
    if (!old || !saved) return item;
    const staffIds = (item.staffNames ?? []).map((name, index) => {
      const previousId = item.staffIds?.[index];
      const previousIndex = previousId ? old.staffIds?.indexOf(previousId) ?? -1 : old.staffNames?.indexOf(name) ?? -1;
      const canonicalId = previousIndex >= 0 ? saved.staffIds?.[previousIndex] : undefined;
      if (canonicalId && previousId && staffSchedules[previousId]) staffSchedules[canonicalId] = staffSchedules[previousId];
      else if (canonicalId && linked.staffSchedules?.[canonicalId] && !staffSchedules[canonicalId]) staffSchedules[canonicalId] = linked.staffSchedules[canonicalId];
      return canonicalId ?? previousId ?? "";
    });
    return { ...item, staffIds };
  });
  return { ...current, services, plantillaItems, staffSchedules };
}
