import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { getAccountProfile, type AccountProfile } from "@/data/accountProfile";
import { onSessionChanged } from "@/lib/sessionEvents";

export function useAccountProfile(visible: boolean) {
  const [profile, setProfile] = useState<AccountProfile | null>(null);
  const [status, setStatus] = useState<"checking" | "verified" | "unavailable" | "signed-out">("checking");
  const [attempt, setAttempt] = useState(0);
  const revision = useRef(0);
  const retry = useCallback(() => setAttempt(value => value + 1), []);

  useEffect(() => {
    let disposed = false;
    let controller: AbortController | undefined;
    const load = async () => {
      const request = ++revision.current;
      controller?.abort();
      const requestController = new AbortController();
      controller = requestController;
      setProfile(null);
      setStatus("checking");
      if (!visible) return;
      const timer = setTimeout(() => requestController.abort(), 15000);
      try {
        const next = await getAccountProfile(requestController.signal);
        if (!disposed && request === revision.current) {
          setProfile(next);
          setStatus(next ? "verified" : "signed-out");
        }
      } catch {
        if (!disposed && request === revision.current) setStatus("unavailable");
      } finally { clearTimeout(timer); }
    };
    const unsubscribe = onSessionChanged(() => { void load(); });
    const activity = AppState.addEventListener("change", state => { if (state === "active") void load(); });
    void load();
    return () => { disposed = true; revision.current++; controller?.abort(); unsubscribe(); activity.remove(); };
  }, [visible, attempt]);

  return { profile: visible ? profile : null, status, retry };
}
