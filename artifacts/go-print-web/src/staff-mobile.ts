import { useEffect, useState, type RefObject } from "react";

// VisualViewport shrinks with the iOS keyboard even when the layout viewport
// does not. Both surfaces and their floating controls follow the visible area.
export function staffViewport(
  layoutHeight: number,
  visibleHeight: number,
  offsetTop: number,
  editing: boolean,
) {
  const height = Math.max(1, Math.min(layoutHeight, visibleHeight));
  return {
    height,
    top: Math.max(0, Math.min(offsetTop, layoutHeight - height)),
    keyboard: editing && (layoutHeight - height > 120 || height < 500),
  };
}

type Bounds = Pick<DOMRect, "left" | "right" | "top" | "bottom" | "height">;
export function navigationClearance(content: Bounds | null, controls: Bounds | null) {
  if (!content || !controls) return 0;
  const overlaps = content.left < controls.right && content.right > controls.left &&
    content.top < controls.bottom && content.bottom > controls.top;
  return overlaps ? controls.height + 24 : 0;
}

export function useSurfaceViewport(
  enabled: boolean,
  shell: RefObject<HTMLElement | null>,
  contentKey = "",
) {
  const [keyboard, setKeyboard] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    const viewport = window.visualViewport;
    const root = document.documentElement;
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (!shell.current || shell.current.closest("[hidden]")) return;
        // Preserve browser zoom for accessibility; don't treat zoom as a keyboard.
        if (viewport && viewport.scale !== 1) return;
        const focused = document.activeElement;
        const editing = Boolean(
          focused &&
          shell.current.contains(focused) &&
          focused.matches(
            "input:not([type=checkbox]):not([type=radio]),textarea,select",
          ),
        );
        const next = staffViewport(
          window.innerHeight,
          viewport?.height ?? window.innerHeight,
          viewport?.offsetTop ?? 0,
          editing,
        );
        root.style.setProperty("--go-vv-height", `${next.height}px`);
        root.style.setProperty("--go-vv-top", `${next.top}px`);
        root.style.setProperty("--go-vv-bottom", `${Math.max(0, window.innerHeight - next.height - next.top)}px`);
        const content = shell.current.querySelector(".work-body");
        const controls = shell.current.querySelector(".floating-navigation");
        shell.current.style.setProperty("--go-navigation-clearance", `${navigationClearance(
          content?.getBoundingClientRect() ?? null, controls?.getBoundingClientRect() ?? null,
        )}px`);
        setKeyboard(next.keyboard);
        if (editing && window.innerWidth <= 800)
          focused?.scrollIntoView({ block: "nearest", inline: "nearest" });
      });
    };
    update();
    viewport?.addEventListener("resize", update);
    viewport?.addEventListener("scroll", update);
    window.addEventListener("resize", update);
    window.addEventListener("popstate", update);
    document.addEventListener("focusin", update);
    document.addEventListener("focusout", update);
    document.addEventListener("click", update);
    const observer = new ResizeObserver(update);
    for (const element of [shell.current, shell.current?.querySelector(".work-body")])
      if (element) observer.observe(element);
    return () => {
      cancelAnimationFrame(frame);
      viewport?.removeEventListener("resize", update);
      viewport?.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      window.removeEventListener("popstate", update);
      document.removeEventListener("focusin", update);
      document.removeEventListener("focusout", update);
      document.removeEventListener("click", update);
      observer.disconnect();
      shell.current?.style.removeProperty("--go-navigation-clearance");
      root.style.removeProperty("--go-vv-height");
      root.style.removeProperty("--go-vv-top");
      root.style.removeProperty("--go-vv-bottom");
    };
  }, [enabled, shell, contentKey]);
  return keyboard;
}

export const useStaffViewport = useSurfaceViewport;
