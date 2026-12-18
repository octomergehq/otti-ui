import { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { useMcpAppEntries, useMcpApps } from "./context";
import { McpAppFrame } from "./frame";

/**
 * The overlay that owns every live view of a chat. It is rendered once,
 * outside the virtualized transcript rows, so views survive scrolling and
 * move between inline, fullscreen and picture-in-picture without their
 * iframe ever being re-parented (which would reload it). Inline views are
 * placed over their transcript slot on every animation frame while any are
 * shown; a view whose slot is virtualized away stays alive, hidden.
 */
export function McpAppsLayer() {
  const apps = useMcpApps();
  const entries = useMcpAppEntries(apps?.store);
  const layerRef = useRef<HTMLDivElement>(null);
  const containers = useRef(new Map<string, HTMLDivElement>());
  const registerContainer = useCallback((toolCallId: string, element: HTMLDivElement | null) => {
    if (element) {
      // Hidden until it has been placed over its slot.
      element.style.visibility = "hidden";
      containers.current.set(toolCallId, element);
    } else containers.current.delete(toolCallId);
  }, []);
  const visible = [...entries.values()].filter((entry) => !entry.failure);
  const inlineCount = visible.filter((entry) => entry.displayMode === "inline").length;
  const store = apps?.store;

  useLayoutEffect(() => {
    if (!store) return;
    const place = () => {
      const layer = layerRef.current;
      if (!layer) return;
      const base = layer.getBoundingClientRect();
      for (const entry of store.getSnapshot().values()) {
        const container = containers.current.get(entry.toolCallId);
        if (!container) continue;
        const style = container.style;
        if (entry.displayMode !== "inline") {
          // Fixed modes are laid out by their classes and React-managed size;
          // drop what inline placement set (a width React set is left alone).
          if (style.top || style.left || style.visibility) style.top = style.left = style.visibility = "";
          if (container.dataset.placedWidth && style.width === container.dataset.placedWidth) style.width = "";
          delete container.dataset.placedWidth;
          continue;
        }
        const slot = store.slot(entry.toolCallId);
        if (!slot?.isConnected) {
          style.visibility = "hidden";
          continue;
        }
        const rect = slot.getBoundingClientRect();
        const top = `${Math.round(rect.top - base.top)}px`;
        const left = `${Math.round(rect.left - base.left)}px`;
        const width = `${Math.round(rect.width)}px`;
        if (style.top !== top) style.top = top;
        if (style.left !== left) style.left = left;
        if (style.width !== width) style.width = width;
        if (container.dataset.placedWidth !== width) container.dataset.placedWidth = width;
        if (style.visibility !== "visible") style.visibility = "visible";
      }
    };
    place();
    if (inlineCount === 0) return;
    let handle = 0;
    const tick = () => {
      place();
      handle = requestAnimationFrame(tick);
    };
    handle = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(handle);
  }, [store, inlineCount, entries]);

  // Keep picture-in-picture above the composer.
  useEffect(() => {
    const layer = layerRef.current;
    const composer = document.querySelector<HTMLElement>(".chat-composer");
    if (!layer || !composer || typeof ResizeObserver === "undefined") return;
    const update = () => layer.style.setProperty("--mcp-apps-pip-bottom", `${Math.round(composer.getBoundingClientRect().height) + 16}px`);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(composer);
    return () => observer.disconnect();
  }, []);

  if (!apps) return null;
  // No z-index: the layer must not form a stacking context, or fixed
  // (fullscreen, picture-in-picture) views could not rise above the page.
  return (
    <div ref={layerRef} data-mcp-apps-layer="" className="pointer-events-none absolute inset-0">
      {visible.map((entry) => (
        <McpAppFrame
          key={entry.toolCallId}
          entry={entry}
          sessionId={apps.sessionId}
          toolState={apps.toolStates[entry.toolCallId]}
          store={apps.store}
          sendAppMessage={apps.sendAppMessage}
          registerContainer={registerContainer}
        />
      ))}
    </div>
  );
}
