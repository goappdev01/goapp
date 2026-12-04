import {
  applyOperation,
  assertWorkspace,
  operationScopeKey,
  type OperationCommand,
  type OperationScope,
  type Workspace,
} from "./spaceOperations";
export type OperationStorage = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
};
/** Adapter boundary for a future authorized CAS server. Current DEV adapter is account-scoped local storage. */
export function createOperationRepository(storage: OperationStorage) {
  const cache = new Map<string, Workspace>(),
    flights = new Map<string, Promise<Workspace | null>>(),
    queues = new Map<string, Promise<unknown>>();
  const listeners = new Map<string, Set<() => void>>();
  const key = (s: OperationScope) =>
    "go_space_operations_dev_v1:" + operationScopeKey(s);
  const notify = (k: string) => listeners.get(k)?.forEach((f) => f());
  const load = (s: OperationScope): Promise<Workspace | null> => {
    const k = key(s);
    if (cache.has(k)) return Promise.resolve(cache.get(k)!);
    const flight = flights.get(k);
    if (flight) return flight;
    const p = storage
      .getItem(k)
      .then((raw) => {
        if (!raw) return null;
        const value: unknown = JSON.parse(raw);
        assertWorkspace(value, s);
        cache.set(k, value);
        return value;
      })
      .finally(() => flights.delete(k));
    flights.set(k, p);
    return p;
  };
  const serial = <T>(s: OperationScope, fn: () => Promise<T>): Promise<T> => {
    const k = key(s),
      prior = queues.get(k) ?? Promise.resolve();
    const next = prior.catch(() => undefined).then(fn);
    queues.set(k, next);
    void next
      .finally(() => {
        if (queues.get(k) === next) queues.delete(k);
      })
      .catch(() => undefined);
    return next;
  };
  return {
    load,
    snapshot: (s: OperationScope) => cache.get(key(s)) ?? null,
    subscribe(s: OperationScope, listener: () => void) {
      const k = key(s),
        set = listeners.get(k) ?? new Set();
      set.add(listener);
      listeners.set(k, set);
      return () => {
        set.delete(listener);
        if (!set.size) listeners.delete(k);
      };
    },
    initialize(s: OperationScope, factory: () => Workspace) {
      return serial(s, async () => {
        const old = await load(s);
        if (old) return old;
        const value = factory();
        assertWorkspace(value, s);
        try {
          await storage.setItem(key(s), JSON.stringify(value));
        } catch {
          throw Error(
            "No se pudo guardar el espacio. Puedes reintentar sin reemplazar los datos existentes.",
          );
        }
        cache.set(key(s), value);
        notify(key(s));
        return value;
      });
    },
    dispatch(s: OperationScope, command: OperationCommand) {
      return serial(s, async () => {
        const previous = await load(s);
        if (!previous) throw Error("Abre primero el espacio de trabajo.");
        const next = applyOperation(previous, s, command);
        if (next === previous) return previous;
        try {
          await storage.setItem(key(s), JSON.stringify(next));
        } catch {
          try {
            const raw = await storage.getItem(key(s));
            if (raw) {
              const confirmed: unknown = JSON.parse(raw);
              assertWorkspace(confirmed, s);
              if (confirmed.appliedCommands.includes(command.id)) {
                cache.set(key(s), confirmed);
                notify(key(s));
                return confirmed;
              }
            }
          } catch {}
          throw Error(
            "No se pudo confirmar el guardado. Conserva los datos y vuelve a intentarlo.",
          );
        }
        cache.set(key(s), next);
        notify(key(s));
        return next;
      });
    },
    /** Clear RAM on session change, never persisted originals. */
    forget(s: OperationScope) {
      cache.delete(key(s));
      notify(key(s));
    },
  };
}
