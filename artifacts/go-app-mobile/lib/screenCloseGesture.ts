import type { GestureResponderEvent } from "react-native";
import { createCalendarCloseResponder } from "./calendarCloseResponder";
import { entryDetailTouchDelivery } from "./entryDetailTouchDelivery";

export type CloseGuideBounds = { x: number; y: number; width: number; height: number };

/** One contact belongs to the measured guide of one screen, including across its controls. */
export function createScreenCloseGesture(options: {
  guide: () => CloseGuideBounds | null;
  /** Calendar is the parent; children must invalidate its touch ticket. */
  parent?: boolean;
  handedness: () => "left" | "right";
  enabled: () => boolean;
  onClose: () => void;
  scrollEnabled: (enabled: boolean) => void;
}) {
  let guide: CloseGuideBounds | null = null, eligible = false, claimed = false;
  let cancellation: GestureResponderEvent | null = null;
  let originX = 0, originY = 0;
  const enabled = () => {
    const current = options.guide();
    return eligible && options.enabled() && !!guide && !!current && current.x === guide.x && current.y === guide.y
      && current.width === guide.width && current.height === guide.height;
  };
  const width = () => (guide?.width ?? 0) * 4;
  const relative = (event: GestureResponderEvent): GestureResponderEvent => {
    const start = guide ? guide.x - (options.handedness() === "right" ? guide.width * 3 : 0) : 0;
    const x = eligible && guide ? Math.max(guide.x, Math.min(guide.x + guide.width, event.nativeEvent.pageX)) : event.nativeEvent.pageX;
    // Responder history is part of the native contract, even when it is not enumerable.
    return { ...event, touchHistory: event.touchHistory, nativeEvent: { ...event.nativeEvent, pageX: x - start },
      stopPropagation: () => event.stopPropagation() };
  };
  const responder = createCalendarCloseResponder({ enabled, width, handedness: options.handedness,
    height: () => (guide?.height ?? 0) * 2,
    detail: !options.parent, onClose: options.onClose });
  const delivery = entryDetailTouchDelivery(responder, { enabled, width, handedness: options.handedness, scrollEnabled: options.scrollEnabled });
  const handlers = delivery.panHandlers;
  const matches = (event: GestureResponderEvent) => !!cancellation && event.nativeEvent.identifier === cancellation.nativeEvent.identifier
    && event.nativeEvent.timestamp >= cancellation.nativeEvent.timestamp;
  return {
    release: () => {
      try { if (cancellation) handlers.onResponderTerminate(cancellation); }
      finally { delivery.release(); cancellation = null; eligible = false; claimed = false; guide = null; }
    },
    panHandlers: {
      ...handlers,
      onStartShouldSetResponderCapture: (event: GestureResponderEvent) => {
        guide = options.guide(); claimed = false; const e = event.nativeEvent;
        originX = e.pageX; originY = e.pageY;
        eligible = !!guide && guide.width > 0 && guide.height > 0 && e.pageX >= guide.x && e.pageX <= guide.x + guide.width
          && e.pageY >= guide.y && e.pageY <= guide.y + guide.height;
        const e2 = relative(event);
        cancellation = { ...e2, nativeEvent: { ...e2.nativeEvent } };
        return handlers.onStartShouldSetResponderCapture(e2);
      },
      onMoveShouldSetResponderCapture: (event: GestureResponderEvent) => {
        const e = relative(event);
        handlers.onMoveShouldSetResponderCapture(e);
        if (!claimed && cancellation) {
          const dx = event.nativeEvent.pageX - originX;
          const dy = event.nativeEvent.pageY - originY;
          if (dy < -12 || Math.abs(dx) > 12 && Math.abs(dx) >= Math.abs(dy)) {
            eligible = false; delivery.release(); return false;
          }
        }
        return handlers.onMoveShouldSetResponder(e);
      },
      onMoveShouldSetResponder: (event: GestureResponderEvent) => handlers.onMoveShouldSetResponder(relative(event)),
      onResponderGrant: (event: GestureResponderEvent) => { claimed = true; handlers.onResponderGrant(relative(event)); },
      onResponderStart: (event: GestureResponderEvent) => {
        handlers.onResponderStart(relative(event));
        if (event.nativeEvent.touches.length > 1) { eligible = false; delivery.release(); }
      },
      onResponderMove: (event: GestureResponderEvent) => handlers.onResponderMove(relative(event)),
      onResponderRelease: (event: GestureResponderEvent) => {
        const current = matches(event);
        try { handlers.onResponderRelease(relative(event)); }
        finally { if (current) { cancellation = null; eligible = false; claimed = false; } }
      },
      onResponderTerminate: (event: GestureResponderEvent) => handlers.onResponderTerminate(relative(event)),
      onResponderReject: (event: GestureResponderEvent) => handlers.onResponderReject(relative(event)),
    },
  };
}
