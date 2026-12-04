import React, {
  Suspense,
  lazy,
  useContext,
  useCallback,
  useTransition,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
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
import { SpaceLoadingState } from "../SpaceLoadingState";
import { SpaceFloatingNavigation } from "../SpaceFloatingNavigation";
import { SectorOrbit } from "./SectorOrbit";
import { PROMOTER_EXPERIENCES, type SpaceExperience } from "./spaceExperiences";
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
    [sector, updateSector] = useState<string | null>(null),
    [legacy, updateLegacy] = useState(!!params.incident);
  const [experience, updateExperience] = useState<SpaceExperience | null>(null);
  const [navigating, startNavigation] = useTransition();
  const setExperience = useCallback(
    (value: SpaceExperience | null) =>
      startNavigation(() => updateExperience(value)),
    [startNavigation],
  );
  const setSector = useCallback(
    (value: React.SetStateAction<string | null>) =>
      startNavigation(() => updateSector(value)),
    [startNavigation],
  );
  const setLegacy = useCallback(
    (value: React.SetStateAction<boolean>) =>
      startNavigation(() => updateLegacy(value)),
    [startNavigation],
  );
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
    setExperience(null);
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
  const allowed =
    access.allowed &&
    !access.checking &&
    !access.unavailable &&
    view.isAdminView &&
    !!access.userId;
  const backFromOriginal = () => {
    setLegacy(false);
    if (experience === "simple") setExperience(null);
  };
  const frame = (content: React.ReactNode) => (
    <View style={ui.screen}>
      {content}
      {navigating && (
        <View
          testID="space-navigation-pending"
          style={{ position: "absolute", top: 0, bottom: 0, left: 0, right: 0 }}
        >
          <SpaceLoadingState />
          <SpaceFloatingNavigation
            screenKey="sector-transition"
            onBack={() => setSector(null)}
            onExit={exit}
          />
        </View>
      )}
    </View>
  );
  if (legacy && allowed)
    return frame(
      <SpaceAsyncBoundary
        key={chunkAttempt}
        onRetry={() => setChunkAttempt((n) => n + 1)}
        onBack={backFromOriginal}
      >
        <Suspense fallback={<SpaceLoadingState />}>
          <LegacyView onBack={backFromOriginal} />
        </Suspense>
      </SpaceAsyncBoundary>,
    );
  if (sector === "promotoras" && experience !== "advanced" && allowed)
    return frame(
      <View
        testID="space-promoter-experiences"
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
          <Text style={[ui.heading, { paddingLeft: 58 }]}>Promotoras</Text>
        </View>
        <SectorOrbit
          entries={PROMOTER_EXPERIENCES.filter(
            (mode) =>
              mode.audience !== "admin" ||
              (access.allowed &&
                !access.checking &&
                !access.unavailable &&
                view.isAdminView),
          )}
          testPrefix="space-promoter-level"
          busy={navigating}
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
            if (id === "simple") {
              setExperience("simple");
              setLegacy(true);
            } else if (
              id === "advanced" &&
              access.allowed &&
              !access.checking &&
              !access.unavailable &&
              view.isAdminView
            )
              setExperience("advanced");
          }}
        />
        <SpaceFloatingNavigation
          screenKey="promoter-experiences"
          onBack={() => {
            retained.delete(access.userId!);
            setSector(null);
            setExperience(null);
          }}
          onExit={exit}
        />
      </View>,
    );
  if (sector && allowed)
    return frame(
      <SpaceAsyncBoundary
        key={chunkAttempt}
        onRetry={() => setChunkAttempt((n) => n + 1)}
        onBack={() => setSector(null)}
      >
        <Suspense
          fallback={
            <View style={[ui.screen, { paddingTop: insets.top + 30 }]}>
              <SpaceLoadingState />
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
              if (sector === "promotoras") {
                setExperience(null);
                return;
              }
              retained.delete(access.userId!);
              setSector(null);
            }}
            onExit={exit}
            onLegacy={() => setLegacy(true)}
          />
        </Suspense>
      </SpaceAsyncBoundary>,
    );
  return frame(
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
        busy={!allowed || navigating}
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
          setExperience(null);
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
    </KeyboardAvoidingView>,
  );
}

/** Isolated development rollout. Production retains the existing guarded module. */
export default function SpaceEntryRoute() {
  return __DEV__ ? (
    <SpaceSectorEntry />
  ) : (
    <Suspense fallback={<SpaceLoadingState />}>
      <Legacy />
    </Suspense>
  );
}
