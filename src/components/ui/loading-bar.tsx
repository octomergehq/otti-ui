import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/** Loads quicker than this show no bar at all. */
const SHOW_AFTER_MS = 120;
/** How long the bar takes to run to its end and fade once the load is done. */
const FINISH_MS = 450;

type Phase = "idle" | "start" | "running" | "done";

/**
 * A thin bar along the top edge of a view while what it shows next loads, drawn as nprogress draws one: it shows
 * once a load takes longer than a moment, creeps towards the end without reaching it, and when the load is done runs
 * to the end and fades. The view's parent places it (it is absolute, at the top of its nearest positioned ancestor).
 */
export function LoadingBar({ active, label = "Loading", className }: { active: boolean; label?: string; className?: string }) {
  const [phase, setPhase] = useState<Phase>("idle");
  const phaseRef = useRef<Phase>("idle");
  phaseRef.current = phase;

  useEffect(() => {
    if (active) {
      // Already running: it goes on. Finishing: a new load starts it over.
      if (phaseRef.current === "start" || phaseRef.current === "running") return;
      const timer = window.setTimeout(() => setPhase("start"), SHOW_AFTER_MS);
      return () => window.clearTimeout(timer);
    }
    if (phaseRef.current === "start" || phaseRef.current === "running") setPhase("done");
  }, [active]);

  useEffect(() => {
    if (phase === "start") {
      // Drawn at its start first, so that it moves from there.
      let frame = window.requestAnimationFrame(() => {
        frame = window.requestAnimationFrame(() => setPhase("running"));
      });
      return () => window.cancelAnimationFrame(frame);
    }
    if (phase === "done") {
      const timer = window.setTimeout(() => setPhase("idle"), FINISH_MS);
      return () => window.clearTimeout(timer);
    }
  }, [phase]);

  if (phase === "idle") return null;
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-busy={phase !== "done"}
      className={cn("pointer-events-none absolute inset-x-0 top-0 z-30 h-0.5 overflow-hidden", className)}
    >
      <div
        className="h-full bg-primary shadow-[0_0_8px_var(--color-primary)]"
        style={
          phase === "start"
            ? { width: "0%" }
            : phase === "running"
              ? { width: "86%", transition: "width 9s cubic-bezier(0.08, 0.7, 0.15, 1)" }
              : { width: "100%", opacity: 0, transition: "width 200ms ease-out, opacity 250ms ease-in 180ms" }
        }
      />
    </div>
  );
}
