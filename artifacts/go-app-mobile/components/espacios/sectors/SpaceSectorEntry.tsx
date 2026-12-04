import React, {
  Suspense,
  lazy,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Text,
  View,
} from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAdminAccess } from "@/contexts/GoAdminAccessContext";
import { useGoView } from "@/contexts/GoViewContext";
import { GoNavigationHand } from "@/components/ui/GoNavigationHand";
import { SpaceAsyncBoundary } from "./SpaceAsyncBoundary";
import { SpaceFloatingNavigation } from "../SpaceFloatingNavigation";
import { SectorOrbit } from "./SectorOrbit";
import { SPACE_SECTORS } from "./sectorConfig";
import { SectorButton, SectorInput, ui } from "./SectorUI";
import {
  beginSpaceTiming,
  endSpaceTiming,
  measureNextSpaceFrame,
  setSpaceTimingOwner,
} from "./spacePerformance";
let workspaceModule: Promise<typeof import("./SectorWorkspace")> | null = null;
export const preloadSectorWorkspace = () =>
  (workspaceModule ??= import("./SectorWorkspace").catch((error) => {
    workspaceModule = null;
    throw error;
  }));
const loadWorkspace = () => preloadSectorWorkspace();
const Legacy = lazy(() =>
  import("../GoEspaciosScreen").then((m) => ({ default: m.GoEspaciosScreen })),
);
const retained = new Map<string, string>();
function SpaceSectorEntry() {
  const hand = useContext(GoNavigationHand),
    access = useAdminAccess(),
    view = useGoView(),
    insets = useSafeAreaInsets(),
    params = useLocalSearchParams<{ incident?: string }>();
  const [query, setQuery] = useState(""),
    [sector, setSector] = useState<string | null>(null),
    [legacy, setLegacy] = useState(!!params.incident);
  const [chunkAttempt, setChunkAttempt] = useState(0);
  const Workspace = useMemo(() => lazy(loadWorkspace), [chunkAttempt]);
  const LegacyView = useMemo(
    () =>
      lazy(() =>
        import("../GoEspaciosScreen").then((m) => ({
          default: m.GoEspaciosScreen,
        })),
      ),
    [chunkAttempt],
  );
  const account = useRef(access.userId);
  const started = useRef(false);
  if (setSpaceTimingOwner(access.userId)) started.current = false;
  if (!started.current) {
    beginSpaceTiming("entry-useful");
    started.current = true;
  }
  useEffect(() => {
    setSector(access.userId ? (retained.get(access.userId) ?? null) : null);
    setLegacy(!!params.incident);
    account.current = access.userId;
  }, [access.userId, params.incident]);
  useEffect(() => {
    if (!access.allowed) return;
    const timeout = setTimeout(() => {
      void preloadSectorWorkspace().catch(() => {
        workspaceModule = null;
      });
    }, 350);
    return () => clearTimeout(timeout);
  }, [access.allowed]);
  useEffect(() => {
    if (access.allowed && view.isAdminView) {
      return measureNextSpaceFrame("entry-useful");
    }
  }, [access.allowed, view.isAdminView]);
  const exit = () => router.replace("/");
  const allowed = access.allowed && view.isAdminView && !!access.userId;
  if (legacy && allowed)
    return (
      <SpaceAsyncBoundary
        key={chunkAttempt}
        onRetry={() => setChunkAttempt((n) => n + 1)}
        onBack={() => setLegacy(false)}
      >
        <Suspense
          fallback={
            <View style={ui.screen}>
              <ActivityIndicator />
              <Text style={ui.muted}>Abriendo tus espacios…</Text>
            </View>
          }
        >
          <LegacyView />
        </Suspense>
      </SpaceAsyncBoundary>
    );
  if (sector && allowed)
    return (
      <SpaceAsyncBoundary
        key={chunkAttempt}
        onRetry={() => setChunkAttempt((n) => n + 1)}
        onBack={() => setSector(null)}
      >
        <Suspense
          fallback={
            <View style={[ui.screen, { paddingTop: insets.top + 30 }]}>
              <ActivityIndicator />
              <Text style={ui.muted}>Abriendo área de trabajo…</Text>
              <SpaceFloatingNavigation
                screenKey="sector-wait"
                onBack={() => setSector(null)}
                onExit={exit}
              />
            </View>
          }
        >
          <Workspace
            key={access.userId}
            userId={access.userId!}
            sectorId={sector}
            onBack={() => {
              retained.delete(access.userId!);
              setSector(null);
            }}
            onExit={exit}
            onLegacy={() => setLegacy(true)}
          />
        </Suspense>
      </SpaceAsyncBoundary>
    );
  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      testID="space-sector-entry"
      onLayout={() => {
        if (allowed) endSpaceTiming("entry-useful", "ui-layout");
      }}
      style={[
        ui.screen,
        {
          paddingTop: insets.top,
          paddingBottom: insets.bottom,
          paddingLeft: insets.left,
          paddingRight: insets.right,
        },
      ]}
    >
      <View style={ui.header}>
        <Text style={[ui.heading, { paddingLeft: 58 }]}>GO Espacios</Text>
        <Text style={ui.muted}>Elige tu actividad</Text>
      </View>
      {!allowed && (
        <Text style={ui.error}>
          {access.checking
            ? "Comprobando acceso…"
            : "Acceso reservado a la cuenta administrativa autorizada."}
        </Text>
      )}
      <SectorOrbit
        entries={SPACE_SECTORS.filter((s) =>
          (s.label + " " + s.capabilities.map((c) => c.label).join(" "))
            .toLocaleLowerCase("es")
            .includes(query.toLocaleLowerCase("es")),
        )}
        busy={!allowed}
        testPrefix="space-sector-menu"
        onGoAi={() =>
          router.push({
            pathname: "/",
            params: {
              openSpaceAi: "espacios",
              spaceAiToken: String(Date.now()),
            },
          })
        }
        onSelect={(id) => {
          Keyboard.dismiss();
          if (!allowed) return;
          beginSpaceTiming("sector-navigation");
          retained.set(access.userId!, id);
          setSector(id);
        }}
      />
      <View
        style={[
          {
            flexDirection: "row",
            gap: 8,
            paddingHorizontal: 12,
            paddingVertical: 4,
            alignItems: "center",
          },
          hand === "left" ? { paddingLeft: 86 } : { paddingRight: 86 },
        ]}
      >
        <View style={{ flex: 1 }}>
          <SectorInput
            value={query}
            onChangeText={setQuery}
            placeholder="Buscar sector"
          />
        </View>
        <SectorButton
          compact
          label="Mis espacios guardados"
          icon="layers"
          disabled={!allowed}
          onPress={() => setLegacy(true)}
        />
      </View>
      <SpaceFloatingNavigation
        screenKey="sector-entry"
        onBack={exit}
        onExit={exit}
      />
    </KeyboardAvoidingView>
  );
}

/** Isolated development rollout. Production retains the existing guarded module. */
export default function SpaceEntryRoute() {
  return __DEV__ ? (
    <SpaceSectorEntry />
  ) : (
    <Suspense fallback={<ActivityIndicator />}>
      <Legacy />
    </Suspense>
  );
}
