/** What the device this page runs on is like, for how a takeover works on it. */
import { useEffect, useState } from "react";
import { toast } from "@/components/ui/toast";

export const isApple = () => typeof navigator !== "undefined" && /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent);
export const coarsePointer = () => typeof matchMedia !== "undefined" && matchMedia("(pointer: coarse)").matches;
export const smallScreen = () => typeof matchMedia !== "undefined" && matchMedia("(max-width: 820px)").matches;
/** A touch screen, also one beside a mouse. */
export const hasTouch = () => coarsePointer() || (typeof navigator !== "undefined" && navigator.maxTouchPoints > 0);

/** True once per device for each key. */
export const firstTime = (key: string): boolean => {
  if (typeof localStorage === "undefined" || localStorage.getItem(key)) return false;
  localStorage.setItem(key, "1");
  return true;
};
/** A tip shown once per device. */
export const tipOnce = (key: string, title: string, description: string) => {
  if (firstTime(key)) toast.info(title, description);
};

/** A takeover's page is dark in every theme: so is what a phone's browser shows of it behind the clock and its own bar. */
export function useDarkPage(): void {
  useEffect(() => {
    const parts = [document.documentElement, document.body], before = parts.map((part) => part.style.backgroundColor);
    for (const part of parts) part.style.backgroundColor = "#0a0a0a";
    return () => parts.forEach((part, index) => (part.style.backgroundColor = before[index]!));
  }, []);
}

/** The visible part of the window: on a phone, what the keyboard leaves. */
export function useVisualViewport() {
  const read = () => {
    const viewport = typeof window !== "undefined" ? window.visualViewport : null;
    return viewport ? { height: viewport.height, top: viewport.offsetTop } : { height: typeof window !== "undefined" ? window.innerHeight : 800, top: 0 };
  };
  const [box, setBox] = useState(read);
  useEffect(() => {
    const viewport = window.visualViewport;
    const update = () => setBox(read());
    viewport?.addEventListener("resize", update);
    viewport?.addEventListener("scroll", update);
    window.addEventListener("resize", update);
    return () => {
      viewport?.removeEventListener("resize", update);
      viewport?.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);
  return box;
}

/** Whether the page is hidden: another app or tab in front. Nothing streams while nobody looks. */
export function usePageHidden(): boolean {
  const [hidden, setHidden] = useState(() => typeof document !== "undefined" && document.visibilityState === "hidden");
  useEffect(() => {
    const update = () => setHidden(document.visibilityState === "hidden");
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);
  return hidden;
}
