import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { getBusinessAccess, resolveBusinessAccess, type BusinessAccessSnapshot } from "@/data/businessAccess";
import { onSessionChanged } from "@/lib/sessionEvents";
import { useGoMode } from "./GoModeContext";

type BusinessAccessValue = {
  snapshot: BusinessAccessSnapshot | null;
  loading: boolean;
  allowed: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  selectBusiness: (id: string) => Promise<void>;
  beginNewBusiness: () => Promise<void>;
};
const Context = createContext<BusinessAccessValue>({ snapshot: null, loading: true, allowed: false, error: null,
  refresh: async () => {}, selectBusiness: async () => {}, beginNewBusiness: async () => {} });
const selectionKey = (userId: string) => `go_selected_business_v1:${userId}`;

export function GoBusinessAccessProvider({ children }: { children: React.ReactNode }) {
  const { activeMode } = useGoMode();
  const [snapshot, setSnapshot] = useState<BusinessAccessSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [checkedMode, setCheckedMode] = useState<string | null>(null);
  const modeRef = useRef(activeMode);
  modeRef.current = activeMode;
  const revision = useRef(0);
  const inFlight = useRef<{ revision: number; promise: Promise<void> } | null>(null);
  const mounted = useRef(false);
  const selection = useRef<{ userId: string; id: string } | null>(null);
  const refresh = useCallback((): Promise<void> => {
    const version = revision.current;
    if (inFlight.current?.revision === version) return inFlight.current.promise;
    setLoading(true);
    setError(null);
    const promise = getBusinessAccess().then(async result => {
      if (!result.userId) { selection.current = null; return result; }
      if (selection.current?.userId !== result.userId) {
        const id = await AsyncStorage.getItem(selectionKey(result.userId));
        selection.current = { userId: result.userId, id: id ?? "" };
      }
      return resolveBusinessAccess(result.businesses, result.userId, selection.current.id || undefined);
    }).then(result => {
      if (mounted.current && version === revision.current) setSnapshot(result);
    }).catch(() => {
      if (mounted.current && version === revision.current) {
        setSnapshot(null);
        setError("No se pudo comprobar tu empresa. Comprueba la conexión y vuelve a intentarlo.");
      }
    }).finally(() => {
      if (mounted.current && version === revision.current) {
        setCheckedMode(modeRef.current);
        setLoading(false);
      }
      if (inFlight.current?.promise === promise) inFlight.current = null;
    });
    inFlight.current = { revision: version, promise };
    return promise;
  }, []);
  const selectBusiness = useCallback(async (id: string) => {
    const current = snapshot;
    if (!current?.userId) throw new Error("Inicia sesión para seleccionar una empresa.");
    const latest = id === "new" || current.businesses.some(row => row.id === id)
      ? current : await getBusinessAccess();
    if (latest.userId !== current.userId) throw new Error("La sesión ha cambiado.");
    const rows = latest.businesses;
    if (id !== "new" && !rows.some(row => row.id === id)) throw new Error("Empresa no disponible para esta cuenta.");
    await AsyncStorage.setItem(selectionKey(current.userId), id);
    selection.current = { userId: current.userId, id };
    setSnapshot(resolveBusinessAccess(rows, current.userId, id));
  }, [snapshot]);
  const beginNewBusiness = useCallback(() => selectBusiness("new"), [selectBusiness]);

  useEffect(() => {
    mounted.current = true;
    const unsubscribe = onSessionChanged(() => {
      revision.current++;
      selection.current = null;
      setSnapshot(null);
      void refresh();
    });
    let previous = AppState.currentState;
    const subscription = AppState.addEventListener("change", next => {
      if (previous === "background" && next === "active") void refresh();
      previous = next;
    });
    return () => {
      mounted.current = false;
      revision.current++;
      unsubscribe();
      subscription.remove();
    };
  }, [refresh]);
  useEffect(() => { void refresh(); }, [activeMode, refresh]);

  const checking = loading || checkedMode !== activeMode;
  return <Context.Provider value={{ snapshot, loading: checking, error, refresh, selectBusiness, beginNewBusiness,
    allowed: !checking && !error && snapshot?.status === "verificada" }}>{children}</Context.Provider>;
}

export function useBusinessAccess() { return useContext(Context); }
