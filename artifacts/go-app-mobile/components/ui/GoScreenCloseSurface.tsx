import { GoNavigationHand } from "./GoNavigationHand";
import React, {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { StyleSheet, View, type ViewProps } from "react-native";
import { calendarGestureOwnership } from "@/lib/calendarGestureOwnership";
import {
  createScreenCloseGesture,
  type CloseGuideBounds,
} from "@/lib/screenCloseGesture";
import { CalendarCloseGuide } from "./CalendarCloseGuide";
import {
  GoScreenLayerActive,
  GoScreenPresentationEpoch,
} from "./GoScreenLayerContext";

const CloseGuide = createContext<{
  set: (bounds: CloseGuideBounds) => void;
  handedness: "left" | "right";
} | null>(null);
const CloseChildren = createContext<{
  register: (id: symbol) => () => void;
} | null>(null);

type ScrollTarget = {
  getNativeScrollRef?: () => ScrollTarget | null;
  getScrollRef?: () => ScrollTarget | null;
  setNativeProps?: (props: { scrollEnabled: boolean }) => void;
};

/** Replaces an existing root View: no extra native layout or navigation layer. */
export function GoScreenCloseSurface({
  as: Root = View,
  handedness: preferredHand,
  enabled = true,
  automatic = false,
  onClose,
  scrollRefs = [],
  onLayout,
  children,
  ...props
}: ViewProps & {
  as?: React.ElementType;
  handedness?: "left" | "right";
  enabled?: boolean;
  automatic?: boolean;
  onClose: () => void;
  scrollRefs?: readonly { current: unknown }[];
}) {
  const configuredHand = useContext(GoNavigationHand);
  const handedness = preferredHand ?? configuredHand;
  const active = useContext(GoScreenLayerActive),
    parent = useContext(CloseChildren),
    closing = useRef(false),
    id = useRef(Symbol("close-window"));
  const [descendants, setDescendants] = useState<ReadonlySet<symbol>>(
    () => new Set(),
  );
  const register = useCallback((key: symbol) => {
    setDescendants((current) =>
      current.has(key) ? current : new Set([...current, key]),
    );
    return () =>
      setDescendants((current) => {
        if (!current.has(key)) return current;
        const next = new Set(current);
        next.delete(key);
        return next;
      });
  }, []);
  const registration = useMemo(() => ({ register }), [register]);
  const present =
    active &&
    props.pointerEvents !== "none" &&
    StyleSheet.flatten?.(props.style)?.display !== "none";
  const available = present && enabled;
  const effective = available && descendants.size === 0;
  useLayoutEffect(
    () => (present ? parent?.register(id.current) : undefined),
    [parent, present],
  );
  const guide = useRef<CloseGuideBounds | null>(null),
    live = useRef({
      active,
      enabled: effective,
      handedness,
      onClose,
      scrollRefs,
    });
  live.current = {
    active,
    enabled: effective,
    handedness,
    onClose,
    scrollRefs,
  };
  const pan = useMemo(
    () =>
      createScreenCloseGesture({
        guide: () => guide.current,
        handedness: () => live.current.handedness,
        enabled: () =>
          live.current.active && live.current.enabled && !closing.current,
        onClose: () => {
          if (closing.current || !live.current.active || !live.current.enabled)
            return;
          closing.current = true;
          try {
            live.current.onClose();
          } finally {
            closing.current = false;
            pan.release();
          }
        },
        scrollEnabled: (enabled) => {
          for (const ref of live.current.scrollRefs) {
            const instance = ref.current as ScrollTarget | null;
            const target =
              instance?.getNativeScrollRef?.() ??
              instance?.getScrollRef?.() ??
              instance;
            target?.setNativeProps?.({ scrollEnabled: enabled });
          }
        },
      }),
    [],
  );
  useLayoutEffect(() => {
    if (!effective) return;
    const release = calendarGestureOwnership.openDetail();
    return () => {
      pan.release();
      release();
    };
  }, [pan, effective]);
  useLayoutEffect(() => {
    if (!effective) pan.release();
  }, [effective, pan]);
  const set = useCallback(
    (bounds: CloseGuideBounds) => {
      const previous = guide.current;
      if (
        previous &&
        (previous.x !== bounds.x ||
          previous.y !== bounds.y ||
          previous.width !== bounds.width ||
          previous.height !== bounds.height)
      )
        pan.release();
      guide.current = bounds;
    },
    [pan],
  );
  const context = useMemo(() => ({ set, handedness }), [set, handedness]);
  return (
    <CloseChildren.Provider value={registration}>
      <CloseGuide.Provider value={context}>
        <Root {...props} {...pan.panHandlers} onLayout={onLayout}>
          {children}
          {automatic && effective && <GoScreenCloseGuide />}
        </Root>
      </CloseGuide.Provider>
    </CloseChildren.Provider>
  );
}

/** Same visual gradient as Calendar; measure its real parent rather than window coordinates. */
export function GoScreenCloseGuide({
  testID = "screen-close-guide",
  onBounds,
}: {
  testID?: string;
  onBounds?: (bounds: CloseGuideBounds) => void;
}) {
  const context = useContext(CloseGuide),
    area = onBounds ? null : context,
    epoch = useContext(GoScreenPresentationEpoch),
    view = useRef<React.ElementRef<typeof View>>(null);
  const configuredHand = useContext(GoNavigationHand);
  const handedness = area?.handedness ?? configuredHand;
  const request = useRef(0);
  const measure = useCallback(() => {
    const version = ++request.current;
    view.current?.measureInWindow((x, y, width, height) => {
      if (
        version !== request.current ||
        ![x, y, width, height].every(Number.isFinite) ||
        width <= 0 ||
        height <= 0
      )
        return;
      const bounds = {
        x: x + (handedness === "right" ? width * 0.75 : 0),
        y: y + height * 0.5,
        width: width * 0.25,
        height: height * 0.5,
      };
      area?.set(bounds);
      onBounds?.(bounds);
    });
  }, [area, onBounds, handedness]);
  useLayoutEffect(() => {
    measure();
    return () => {
      request.current++;
    };
  }, [measure, epoch]);
  return (
    <View
      ref={view}
      testID={testID + "-bounds"}
      collapsable={false}
      onLayout={measure}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={StyleSheet.absoluteFill}
    >
      <CalendarCloseGuide handedness={handedness} testID={testID} />
    </View>
  );
}
