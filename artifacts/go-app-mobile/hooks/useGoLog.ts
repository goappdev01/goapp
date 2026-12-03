import { useEffect, useCallback, useSyncExternalStore, type Dispatch, type SetStateAction } from "react";
import { assertTaskUser } from "@/lib/goTaskAccess";
import type { CompletionScope } from "@/lib/goActionCompletion";
import type { GoEntry } from "@/components/AgendaOperativa";
import { getGoLogSnapshot, readGoLog, subscribeGoLog, updateGoLog } from "@/lib/goLogStore";

const setGoLog: Dispatch<SetStateAction<GoEntry[]>> = update => {
  void updateGoLog(entries => ({
    entries: typeof update === "function" ? update(entries) : update,
    result: undefined,
  })).catch(error => console.warn("[GO] No se pudo guardar la agenda", error));
};
/** Manual GO and IA observe and update the same committed record. */
export function useGoLog(scope?: CompletionScope | null): [GoEntry[], Dispatch<SetStateAction<GoEntry[]>>] {
  const entries = useSyncExternalStore(subscribeGoLog, getGoLogSnapshot, getGoLogSnapshot);
  useEffect(() => {
    void readGoLog().catch(error => console.warn("[GO] No se pudo leer la agenda", error));
  }, []);
  const scopedSetter = useCallback<Dispatch<SetStateAction<GoEntry[]>>>(update => {
    if (!scope) { setGoLog(update); return; }
    void updateGoLog(async previous => {
      await assertTaskUser(scope.userId);
      const ids = new Set(previous.map(entry => entry.id));
      const next = typeof update === "function" ? update(previous) : update;
      return { entries: next.map(entry => !ids.has(entry.id) && !entry.reservationId
        && !["GO_BOOKING","GO_RESERVA"].includes(entry.type || "")
        ? { ...entry, ownerUserId: entry.ownerUserId || scope.userId, actionContext: entry.actionContext || entry.taskContext || scope.context } : entry), result: undefined };
    }).catch(error => console.warn("[GO] No se pudo guardar la agenda", error));
  }, [scope?.userId, scope?.context]);
  return [entries, scope ? scopedSetter : setGoLog];
}
