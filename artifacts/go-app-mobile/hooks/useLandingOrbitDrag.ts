import { useEffect, useMemo, useRef, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Gesture } from "react-native-gesture-handler";
import { runOnJS, useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import * as Haptics from "expo-haptics";
import { clampLandingOrbitOffset, createLandingOrbitPositionStore, landingOrbitDragLimits,
  landingOrbitPositionKey, recordLandingOrbitPosition, restoreLandingOrbitOffset,
  type OrbitDragLayout, type OrbitPoint, type OrbitPosition } from "@/components/landing/landingOrbitPosition";

const store = createLandingOrbitPositionStore(AsyncStorage);
/** Same native long-press pan used by GO floating controls. Movement stays on the UI thread. */
export function useLandingOrbitDrag({ account, layout, enabled, parentGesture, onError, onRelease }: {
  account: string | null; layout: OrbitDragLayout; enabled: boolean; parentGesture: ReturnType<typeof Gesture.Pan>;
  onError: (message: string) => void; onRelease?: () => void;
}) {
  const key = landingOrbitPositionKey(account, layout.alignment, layout.preset), signature = JSON.stringify(layout);
  const [loadedKey, setLoadedKey] = useState<string | null>(null), [dragging, setDragging] = useState(false);
  const [position,setPosition] = useState<OrbitPoint>({x:0,y:0});
  const publishPosition = (point:OrbitPoint) => setPosition(previous=>previous.x===point.x&&previous.y===point.y?previous:point);
  const preferred = useRef<{ key: string; record: OrbitPosition | null } | null>(null);
  const live = useRef({ key, layout, onError, signature, onRelease }); live.current = { key, layout, onError, signature, onRelease };
  const epoch = useRef(0), blockedPress = useRef(false), mounted = useRef(true);
  const x = useSharedValue(0), y = useSharedValue(0), startX = useSharedValue(0), startY = useSharedValue(0);
  const originX = useSharedValue(0), originY = useSharedValue(0), started = useSharedValue(false);
  const limits = landingOrbitDragLimits(layout);
  const ready = !!key && loadedKey === key;
  const canDrag = enabled && ready && limits.minX <= limits.maxX && limits.minY <= limits.maxY;
  const fail = (message: string) => { if (mounted.current) live.current.onError(message); };
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; epoch.current++; }; }, []);
  useEffect(() => {
    const revision = ++epoch.current;
    preferred.current = null; started.value = false; x.value = 0; y.value = 0; publishPosition({x:0,y:0}); setDragging(false);
    if (!key) { setLoadedKey(null); return; }
    void store.read(key).then(async record => {
      if (record) return record;
      // Preserve the last pre-size preference only for its actual size. Never copy it to other presets or rewrite it.
      const legacyKey = landingOrbitPositionKey(account, layout.alignment);
      const legacy = legacyKey ? await store.read(legacyKey) : null;
      return legacy?.preset === layout.preset ? legacy : null;
    }).then(record => {
      if (revision !== epoch.current || live.current.key !== key || !mounted.current) return;
      preferred.current = { key, record };
      const point = restoreLandingOrbitOffset(record, live.current.layout); x.value = point.x; y.value = point.y; publishPosition(point);
      setLoadedKey(key);
    }).catch(() => {
      if (revision !== epoch.current || live.current.key !== key || !mounted.current) return;
      preferred.current = { key, record: null }; setLoadedKey(key);
      fail("No se pudo recuperar la posición de GO. Puedes volver a colocarla.");
    });
    return () => { epoch.current++; };
  }, [key]);
  useEffect(() => {
    if (!ready || preferred.current?.key !== key) return;
    // Rotation, insets and text size clamp DISPLAY only, never overwrite the chosen record.
    started.value = false; setDragging(false);
    const point = restoreLandingOrbitOffset(preferred.current.record, layout); x.value = point.x; y.value = point.y; publishPosition(point);
  }, [signature, ready, key]);
  useEffect(() => {
    if (canDrag || !started.value) return;
    started.value = false; x.value = originX.value; y.value = originY.value; setDragging(false);
  }, [canDrag]);
  const isCurrent = (gestureKey: string | null, revision: number, geometry: string) =>
    !!gestureKey && live.current.key === gestureKey && revision === epoch.current && geometry === live.current.signature && mounted.current;
  const begin = (gestureKey: string | null, revision: number, geometry: string) => {
    if (!isCurrent(gestureKey, revision, geometry)) return;
    blockedPress.current = true; setDragging(true); Haptics.selectionAsync().catch(() => {});
  };
  const finish = (point: OrbitPoint, gestureKey: string | null, revision: number, geometry: string) => {
    if (!gestureKey || !isCurrent(gestureKey, revision, geometry)) return;
    publishPosition(point); setDragging(false); blockedPress.current = true; live.current.onRelease?.();
    const record = recordLandingOrbitPosition(live.current.layout, point);
    preferred.current = { key: gestureKey, record };
    void store.write(gestureKey, record).then(() => {
      // Screen points only, no account, contents, device location or external transmission.
      console.info("[landing-orbit-position]", { center: record.center, viewport: record.viewport,
        surface: record.surface, translation: record.translation, preset: record.preset, alignment: record.alignment });
    }).catch(() => { if (live.current.key === gestureKey) fail("No se pudo guardar la posición de GO. Vuelve a moverla para reintentar."); });
  };
  const cancel = (gestureKey: string | null, revision: number, geometry: string) => {
    if (!isCurrent(gestureKey, revision, geometry)) return;
    setDragging(false); blockedPress.current = true; live.current.onRelease?.();
  };
  // Live callbacks avoid recreating the recognizer when unrelated Landing state changes.
  const callbacks = useRef({ begin, finish, cancel }); callbacks.current = { begin, finish, cancel };
  const beginJS = (gestureKey: string | null, revision: number, geometry: string) => callbacks.current.begin(gestureKey, revision, geometry);
  const finishJS = (point: OrbitPoint, gestureKey: string | null, revision: number, geometry: string) => callbacks.current.finish(point, gestureKey, revision, geometry);
  const cancelJS = (gestureKey: string | null, revision: number, geometry: string) => callbacks.current.cancel(gestureKey, revision, geometry);
  const revision = epoch.current;
  const gesture = useMemo(() => Gesture.Pan().enabled(canDrag).activateAfterLongPress(500).maxPointers(1)
    .blocksExternalGesture(parentGesture)
    .onStart(event => {
      "worklet";
      started.value = true; originX.value = x.value; originY.value = y.value;
      startX.value = x.value - event.translationX; startY.value = y.value - event.translationY;
      runOnJS(beginJS)(key, revision, signature);
    })
    .onUpdate(event => {
      "worklet";
      if (!started.value) return;
      const point = clampLandingOrbitOffset({ x: startX.value + event.translationX, y: startY.value + event.translationY }, limits);
      x.value = point.x; y.value = point.y;
    })
    .onEnd((_event, success) => {
      "worklet";
      if (!started.value || !success) return;
      started.value = false; runOnJS(finishJS)({ x: x.value, y: y.value }, key, revision, signature);
    })
    .onFinalize((_event, success) => {
      "worklet";
      if (!started.value) return;
      started.value = false;
      if (!success) { x.value = originX.value; y.value = originY.value; }
      runOnJS(cancelJS)(key, revision, signature);
    }), [canDrag, key, revision, signature, parentGesture]);
  const style = useAnimatedStyle(() => {
    const point = clampLandingOrbitOffset({x:x.value,y:y.value},limits);
    return {transform:[{translateX:point.x},{translateY:point.y}]};
  });
  const helpStyle = useAnimatedStyle(() => {
    const point = clampLandingOrbitOffset({x:x.value,y:y.value},limits);
    return {transform:[{translateX:point.x},{translateY:point.y}]};
  });
  const panelStyle = useAnimatedStyle(() => {
    const point=clampLandingOrbitOffset({x:x.value,y:y.value},limits);
    return {transform:[{translateY:point.y-position.y}]};
  });
  return { gesture, style, helpStyle, position, panelStyle, ready, dragging, enabled: canDrag, holdToMove: enabled,
    startTouch: () => { if (!started.value) blockedPress.current = false; },
    suppressTap: () => { blockedPress.current = true; },
    blocksTap: () => blockedPress.current || started.value };
}

/** Explicit owner diagnostic only. Reads the three scoped preferences; no identity or unrelated storage is exported. */
export async function readSavedLandingOrbitPositions(account:string,alignment:OrbitDragLayout["alignment"]){
  if(!account)throw Error("Cuenta no disponible.");
  const legacy=await store.read(landingOrbitPositionKey(account,alignment)!);
  const positions:OrbitPosition[]=[],missing:string[]=[];
  for(const preset of ["compacto","estandar","grande"]){
    const current=await store.read(landingOrbitPositionKey(account,alignment,preset)!);
    const record=current??(legacy?.preset===preset?legacy:null);
    if(record){const {version,center,translation,footprint,viewport,surface,alignment,preset,savedAt}=record;
      positions.push({version,center,translation,footprint,viewport,surface,alignment,preset,savedAt});
    }else missing.push(preset);
  }
  return {version:1,positions,missing};
}
