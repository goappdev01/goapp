import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { getBusinessAccess, selectBusinessAccess, type BusinessAccessSnapshot } from "@/data/businessAccess";
import { onSessionChanged } from "@/lib/sessionEvents";
import { useGoMode } from "./GoModeContext";

type BusinessAccessValue = {
  snapshot: BusinessAccessSnapshot | null;
  loading: boolean;
  allowed: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  selectBusiness: (businessId: string) => Promise<void>;
};
const Context = createContext<BusinessAccessValue>({ snapshot: null, loading: true, allowed: false, error: null, refresh: async () => {},
  selectBusiness: async () => { throw new Error("No se pudo seleccionar la empresa."); } });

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
  const selection = useRef<Promise<void> | null>(null);
  const refresh = useCallback((): Promise<void> => {
    if (selection.current) return selection.current.catch(() => {});
    const version = revision.current;
    if (inFlight.current?.revision === version) return inFlight.current.promise;
    setLoading(true);
    setError(null);
    const promise = getBusinessAccess().then(result => {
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

  const selectBusiness = useCallback((businessId: string): Promise<void> => {
    if (selection.current) return selection.current;
    const version = ++revision.current; // An older refresh cannot replace the explicit selection.
    // Keep the already-authorized company mounted while checking the target.
    // Setting global loading here would unmount the entire Landing/panel.
    setError(null);
    const promise = selectBusinessAccess(businessId).then(next => {
      if (!mounted.current || version !== revision.current) throw new Error("La sesión ha cambiado.");
      setSnapshot(next);
    }).catch(error => {
      if (mounted.current && version === revision.current) {
        setSnapshot(null);
        setError("No se pudo comprobar la empresa seleccionada. Reintenta; tus datos se conservan.");
      }
      throw error;
    }).finally(() => {
      if (mounted.current && version === revision.current) {
        setCheckedMode(modeRef.current); setLoading(false);
      }
      if (selection.current === promise) selection.current = null;
    });
    selection.current = promise;
    return promise;
  }, []);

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
  return <Context.Provider value={{ snapshot, loading: checking, error, refresh, selectBusiness,
    allowed: !checking && !error && snapshot?.status === "verificada" }}>{children}</Context.Provider>;
}

export function useBusinessAccess() { return useContext(Context); }
