import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Modal as NativeModal,
  StyleSheet,
  View,
  type ModalProps,
} from "react-native";
import { GoNavigationHand } from "./GoNavigationHand";
import { GoScreenCloseSurface } from "./GoScreenCloseSurface";
import {
  GoScreenLayerActive,
  GoScreenPresentationEpoch,
  useGoNativePresentation,
} from "./GoScreenLayerContext";
export {
  GoScreenLayerActive,
  GoScreenPresentationEpoch,
} from "./GoScreenLayerContext";
export type GoScreenModalProps = ModalProps & {
  closeGesture?: "automatic" | "manual" | "disabled";
  closeGestureEnabled?: boolean;
  onGradientClose?: () => void;
  closeGestureReason?: string;
};
type CloseOptions = {
  closeGesture?: GoScreenModalProps["closeGesture"];
  closeGestureEnabled?: boolean;
  onGradientClose?: () => void;
  epoch?: number;
};
type Layer = CloseOptions & {
  id: number;
  children: React.ReactNode;
  onShow: () => void;
  onDismiss: () => void;
  onBack: () => void;
};
type Host = { put: (layer: Layer) => void; remove: (id: number) => void };
const ScreenHost = createContext<Host | null>(null);
let nextScreenId = 0;
function WindowSurface({
  children,
  onClose,
  enabled = true,
  closeGesture = "automatic",
  ...props
}: React.ComponentProps<typeof View> & {
  onClose?: () => void;
  enabled?: boolean;
  closeGesture?: GoScreenModalProps["closeGesture"];
}) {
  const hand = useContext(GoNavigationHand);
  return closeGesture === "automatic" && onClose ? (
    <GoScreenCloseSurface
      {...props}
      automatic
      handedness={hand}
      onClose={onClose}
      enabled={enabled}
    >
      {children}
    </GoScreenCloseSurface>
  ) : (
    <View {...props}>{children}</View>
  );
}
function PresentedLayer({ layer, top }: { layer: Layer; top: boolean }) {
  const parentActive = useContext(GoScreenLayerActive),
    current = useRef(layer);
  current.current = layer;
  useEffect(() => {
    current.current.onShow();
    return () => current.current.onDismiss();
  }, []);
  return (
    <GoScreenLayerActive.Provider value={parentActive && top}>
      <GoScreenPresentationEpoch.Provider value={layer.epoch ?? 0}>
        <WindowSurface
          testID="go-presented-layer"
          pointerEvents={top ? "auto" : "none"}
          accessibilityViewIsModal={top}
          accessibilityElementsHidden={!top}
          importantForAccessibility={top ? "auto" : "no-hide-descendants"}
          style={StyleSheet.absoluteFill}
          closeGesture={layer.closeGesture}
          enabled={top && layer.closeGestureEnabled !== false}
          onClose={() => current.current.onGradientClose?.()}
        >
          {layer.children}
        </WindowSurface>
      </GoScreenPresentationEpoch.Provider>
    </GoScreenLayerActive.Provider>
  );
}
/** Single presenter and single Calendar close engine. Layout and existing back callbacks are preserved. */
export function GoScreenHost({
  children,
  registerBack,
  onGradientClose,
  closeGesture = "manual",
  closeGestureEnabled = true,
}: {
  children: React.ReactNode;
  registerBack?: (handler: (() => boolean) | null) => void;
} & CloseOptions) {
  const parentActive = useContext(GoScreenLayerActive),
    [layers, setLayers] = useState<Layer[]>([]),
    live = useRef(layers);
  live.current = layers;
  const put = useCallback(
    (layer: Layer) =>
      setLayers((previous) => {
        const index = previous.findIndex((v) => v.id === layer.id);
        return index < 0
          ? [...previous, layer]
          : previous.map((v) => (v.id === layer.id ? layer : v));
      }),
    [],
  );
  const remove = useCallback(
    (id: number) =>
      setLayers((previous) =>
        previous.some((v) => v.id === id)
          ? previous.filter((v) => v.id !== id)
          : previous,
      ),
    [],
  );
  const host = useMemo(() => ({ put, remove }), [put, remove]);
  const back = useCallback(() => {
    const top = live.current.at(-1);
    if (!top) return false;
    top.onBack();
    return true;
  }, []);
  useEffect(() => {
    registerBack?.(back);
    return () => registerBack?.(null);
  }, [back, registerBack]);
  return (
    <ScreenHost.Provider value={host}>
      <WindowSurface
        testID="go-screen-host"
        style={{ flex: 1 }}
        closeGesture={closeGesture}
        enabled={!layers.length && closeGestureEnabled}
        onClose={onGradientClose}
      >
        <View
          pointerEvents={layers.length ? "none" : "auto"}
          accessibilityElementsHidden={!!layers.length}
          importantForAccessibility={
            layers.length ? "no-hide-descendants" : "auto"
          }
          style={{ flex: 1 }}
        >
          <GoScreenLayerActive.Provider value={parentActive && !layers.length}>
            {children}
          </GoScreenLayerActive.Provider>
        </View>
        {layers.map((layer, index) => (
          <PresentedLayer
            key={layer.id}
            layer={layer}
            top={index === layers.length - 1}
          />
        ))}
      </WindowSurface>
    </ScreenHost.Provider>
  );
}
export function GoScreenModal({
  children,
  visible = true,
  onShow,
  onDismiss,
  onRequestClose,
  closeGesture = "automatic",
  closeGestureEnabled = true,
  onGradientClose,
  closeGestureReason: _reason,
  ...props
}: GoScreenModalProps) {
  const host = useContext(ScreenHost),
    [id] = useState(() => ++nextScreenId),
    [epoch, setEpoch] = useState(0);
  const nativeActive = useGoNativePresentation(!host && visible);
  const callbacks = useRef({
    onShow,
    onDismiss,
    onRequestClose,
    visible,
    onGradientClose,
  });
  callbacks.current = {
    onShow,
    onDismiss,
    onRequestClose,
    visible,
    onGradientClose,
  };
  const shown = useRef(false),
    nestedBack = useRef<(() => boolean) | null>(null);
  const back = useCallback(() => {
    const fn = callbacks.current.onRequestClose;
    if (fn) Reflect.apply(fn, undefined, [{ nativeEvent: {} }]);
  }, []);
  const close = useCallback(() => {
    if (callbacks.current.onGradientClose) callbacks.current.onGradientClose();
    else back();
  }, [back]);
  const layer = useMemo<Layer>(
    () => ({
      id,
      children,
      epoch,
      closeGesture,
      closeGestureEnabled: visible && closeGestureEnabled && !!onRequestClose,
      onGradientClose: close,
      onBack: back,
      onShow: () => {
        if (!shown.current) {
          shown.current = true;
          setEpoch((v) => v + 1);
          if (callbacks.current.onShow)
            Reflect.apply(callbacks.current.onShow, undefined, [
              { nativeEvent: {} },
            ]);
        }
      },
      onDismiss: () => {
        if (!callbacks.current.visible) callbacks.current.onDismiss?.();
      },
    }),
    [
      id,
      children,
      epoch,
      closeGesture,
      closeGestureEnabled,
      visible,
      onRequestClose,
      close,
      back,
    ],
  );
  useLayoutEffect(() => {
    if (!host) return;
    if (visible) host.put(layer);
    else {
      shown.current = false;
      host.remove(id);
    }
  }, [host, id, layer, visible]);
  useLayoutEffect(
    () => () => {
      host?.remove(id);
    },
    [host, id],
  );
  if (host) return null;
  return (
    <NativeModal
      {...props}
      visible={visible}
      onShow={(event) => {
        setEpoch((v) => v + 1);
        onShow?.(event);
      }}
      onDismiss={onDismiss}
      onRequestClose={(event) => {
        if (!nestedBack.current?.()) onRequestClose?.(event);
      }}
    >
      <GoScreenLayerActive.Provider value={nativeActive}>
        <GoScreenPresentationEpoch.Provider value={epoch}>
          <GoScreenHost
            closeGesture={closeGesture}
            closeGestureEnabled={
              visible && closeGestureEnabled && !!onRequestClose
            }
            onGradientClose={close}
            registerBack={(handler) => {
              nestedBack.current = handler;
            }}
          >
            {children}
          </GoScreenHost>
        </GoScreenPresentationEpoch.Provider>
      </GoScreenLayerActive.Provider>
    </NativeModal>
  );
}
