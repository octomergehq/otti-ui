/** The parts of a page that shows a live picture: a browser's tab taken over, or a computer's screen. The page is dark,
 * whatever the theme, so that the picture is what one sees. */
import { useEffect, useRef, type ReactNode, type RefObject } from "react";
import { Check, Loader2, MousePointer2, Play, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { onlySignInChoice, signInLabel, useSignIn, useSignInProviders } from "@/app/sign-in";
import { authClient } from "@/platform-lib/auth-client";
import { useSidebarLayout } from "@/app/components/use-sidebar-layout";
import { entryMark, stepBack } from "@/app/navigation/app-history";
import { inDesktop } from "@/app/desktop/bridge";
import { openInBrowser } from "@/app/desktop/browser-only";
import type { TouchCue } from "./hand";
import type { View } from "./layout";
import type { TakeoverStatus } from "./takeover-connection";

export function Centered({ children }: { children: ReactNode }) {
  return <div className="fixed inset-0 flex items-center justify-center bg-neutral-950 p-6 text-neutral-100">{children}</div>;
}

/** Shows the page to its owner in a browser session of their own, which the picture needs: it asks others to sign in
 * (`signIn` says why), and the desktop app, whose window has no browser session, to open it in the browser (`desktop`). */
export function OwnBrowserSession({ signIn: reason, desktop, children }: { signIn: string; desktop: string; children: ReactNode }) {
  const session = authClient.useSession();
  const { signIn, pending, error } = useSignIn(typeof window === "undefined" ? "/" : `${window.location.pathname}${window.location.search}`);
  const providers = useSignInProviders(!session.isPending && !session.data);
  if (session.isPending)
    return (
      <Centered>
        <Loader2 aria-hidden className="size-6 animate-spin opacity-70" />
      </Centered>
    );
  if (!session.data)
    return (
      <Centered>
        <div className="max-w-sm space-y-3 text-center text-sm">
          <p className="opacity-80">{reason}</p>
          <Button type="button" onClick={() => signIn(onlySignInChoice(providers.data))} disabled={pending}>
            {pending ? <Loader2 aria-hidden className="size-4 animate-spin" /> : null}
            {signInLabel(providers.data)}
          </Button>
          {error ? <p className="text-red-400">{error}</p> : null}
        </div>
      </Centered>
    );
  if (inDesktop)
    return (
      <Centered>
        <div className="max-w-sm space-y-3 text-center text-sm">
          <p className="opacity-80">{desktop}</p>
          <Button type="button" onClick={() => void openInBrowser()}>
            Open in browser
          </Button>
        </div>
      </Centered>
    );
  return children;
}

/** The ways away from the page: `leave` closes its window, or on a phone steps back to the chat beneath it; `back` goes
 * to the page that led here (`?from=`), else to `home`. */
export function useWaysOut(home: string) {
  // On a phone a chat's link opens the page here, over the chat (navigation/use-page-links.ts): one step back is the chat.
  const phone = useSidebarLayout() === "phone";
  const overPage = () => phone && entryMark().step > 0;
  return {
    /** Whether a page of this app led here, which `back` shows again. */
    leads: () => overPage() || new URLSearchParams(window.location.search).has("from"),
    leave(closed: () => void) {
      if (overPage()) return stepBack();
      // Opened from a chat's link: closing this window shows the chat again.
      window.close();
      setTimeout(closed, 300);
    },
    back() {
      if (overPage()) return stepBack();
      // Only a page of this origin: `from` comes from the address, which anyone can write.
      const from = new URLSearchParams(window.location.search).get("from");
      let target: URL | null = null;
      try {
        target = from ? new URL(from, window.location.origin) : null;
      } catch {
        target = null;
      }
      if (target && target.origin === window.location.origin) window.location.assign(`${target.pathname}${target.search}${target.hash}`);
      else if (window.history.length > 1) window.history.back();
      else window.location.assign(home);
    },
  };
}

/** The header's Done, which gives back what was taken over: a tab, or a computer's screen. */
export function DoneButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <Button
      type="button"
      className="gap-1.5 rounded-full bg-emerald-600 text-[15px] font-semibold text-white shadow-[0_1px_2px_rgb(0_0_0/0.4),inset_0_1px_0_rgb(255_255_255/0.18)] hover:bg-emerald-500 has-[>svg]:px-3.5"
      onClick={onClick}
      aria-label={label}
    >
      <Check aria-hidden strokeWidth={3.2} />
      Done
    </Button>
  );
}

/** Live, paused, connecting or ended, as a dot and a word (`word`: another one instead). */
export function StatusDot({ status, paused, word }: { status: TakeoverStatus; paused: boolean; word?: string }) {
  const live = status.phase === "live" && !paused;
  const color = status.phase === "ended" ? "bg-neutral-500" : status.phase !== "live" ? "bg-amber-400" : paused ? "bg-neutral-400" : "bg-red-500";
  const label = word ?? (status.phase === "ended" ? "Ended" : status.phase !== "live" ? "Connecting" : paused ? "Paused" : "Live");
  return (
    <span className="flex shrink-0 items-center gap-1">
      <span aria-hidden className={cn("inline-block size-2 rounded-full", color, live && "animate-pulse")} />
      <span className="font-medium text-neutral-300">{label}</span>
      <span aria-hidden>·</span>
    </span>
  );
}

export function ToolbarButton({ label, active, onClick, className, children }: { label: string; active?: boolean; onClick: () => void; className?: string; children: ReactNode }) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      aria-label={label}
      title={label}
      aria-pressed={active}
      // Keeps the hidden field's focus, so the phone's keyboard stays open.
      onPointerDown={(event) => event.preventDefault()}
      onClick={onClick}
      className={cn("text-neutral-200 hover:bg-white/10 hover:text-white", active && "bg-white/15 text-white", className)}
    >
      {children}
    </Button>
  );
}

/** Where a held finger keeps the source's mouse button down (a ring around the
 * finger), or where pointer mode left the source's pointer, which the picture
 * does not show. */
export function TouchCueMark({ cue, view }: { cue: TouchCue; view: View }) {
  return (
    <div aria-hidden className="pointer-events-none absolute size-0" style={{ left: view.x + cue.x * view.scale, top: view.y + cue.y * view.scale }}>
      {cue.kind === "press" ? (
        <span className="absolute -top-8 -left-8 size-16 animate-in rounded-full border-2 border-emerald-400 bg-emerald-400/25 shadow-[0_0_0_1px_rgba(0,0,0,0.45)] duration-150 fade-in-0 zoom-in-50" />
      ) : (
        <PointerArrow />
      )}
    </div>
  );
}
/** The pointer's arrow, its tip at the corner of a box without a size. */
export function PointerArrow() {
  // The arrow's tip is 4 px into its 24 px box.
  return <MousePointer2 className="absolute -top-1 -left-1 size-6 fill-white text-neutral-900 drop-shadow-[0_1px_1.5px_rgba(0,0,0,0.6)]" strokeWidth={1.75} />;
}

/** What touch does now, in words at the stage's foot: a held finger keeps the button down, or pointer mode is on. */
export function TouchStatus({ pressing, pointerMode, raised, onPointerModeOff }: { pressing: boolean; pointerMode: boolean; raised: boolean; onPointerModeOff: () => void }) {
  const place = cn("absolute left-3 flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium text-white shadow-lg", raised ? "bottom-16" : "bottom-4");
  if (pressing)
    return (
      <div role="status" className={cn("pointer-events-none bg-emerald-600", place)}>
        <span aria-hidden className="size-2 rounded-full bg-white" /> Mouse button down
      </div>
    );
  if (!pointerMode) return null;
  return (
    <button
      type="button"
      data-takeover-control
      aria-label="Pointer mode is on: one finger moves the mouse pointer. Turn it off to scroll"
      className={cn("bg-neutral-900/90 ring-1 ring-white/20", place)}
      onClick={onPointerModeOff}
    >
      <MousePointer2 aria-hidden className="size-3.5" /> Pointer mode <X aria-hidden className="size-3.5 opacity-70" />
    </button>
  );
}

/** How long a tip stays by itself. */
const TIP_MS = 15_000;
/** A tip at the top of the stage: there it covers no button, and on an upright phone not the picture either. */
export function StageTip({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const timer = setTimeout(() => close.current(), TIP_MS);
    return () => clearTimeout(timer);
  }, []);
  return (
    <div data-takeover-control role="status" className="absolute inset-x-3 top-3 mx-auto flex max-w-md items-start gap-2 rounded-xl bg-neutral-900/95 py-2 pr-1.5 pl-4 text-sm shadow-xl ring-1 ring-white/20">
      <div className="min-w-0 flex-1 py-1">
        <p className="font-medium">{title}</p>
        <p className="text-neutral-300">{children}</p>
      </div>
      <ToolbarButton label="Close the tip" onClick={onClose}>
        <X aria-hidden />
      </ToolbarButton>
    </div>
  );
}

/** How long something said in passing shows. */
const NOTE_MS = 8_000;
/** A few words in passing, at the top of the stage. Taps go through them to the picture, which may fill the stage: they
 * hold up nobody. Goes by itself (`onGone`). */
export function StageNote({ children, onGone }: { children: ReactNode; onGone: () => void }) {
  const gone = useRef(onGone);
  gone.current = onGone;
  useEffect(() => {
    const timer = setTimeout(() => gone.current(), NOTE_MS);
    return () => clearTimeout(timer);
  }, []);
  return (
    <div role="status" className="pointer-events-none absolute inset-x-3 top-3 flex justify-center">
      <span className="rounded-full bg-neutral-900/90 px-4 py-2 text-sm font-medium shadow-xl ring-1 ring-white/20">{children}</span>
    </div>
  );
}

/** `control`: this page's own controls, which the source never receives input from. */
export function Overlay({ children, translucent, control }: { children: ReactNode; translucent?: boolean; control?: boolean }) {
  return (
    <div
      data-takeover-control={control ? "" : undefined}
      className={cn("absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center", translucent ? "bg-neutral-950/60" : "bg-neutral-950/90")}
    >
      {children}
    </div>
  );
}
export function Working({ children, translucent }: { children: ReactNode; translucent?: boolean }) {
  return (
    <Overlay translucent={translucent}>
      <Loader2 aria-hidden className="size-6 animate-spin opacity-70" />
      <p className="text-sm opacity-80">{children}</p>
    </Overlay>
  );
}
export function PausedOverlay({ children, onResume }: { children: ReactNode; onResume: () => void }) {
  return (
    <Overlay translucent control>
      <Button type="button" variant="secondary" onClick={onResume}>
        <Play aria-hidden /> Resume
      </Button>
      <p className="text-xs opacity-70">{children}</p>
    </Overlay>
  );
}

/** The hidden field that typing goes through (keyboard.ts). */
export function TypingField({ fieldRef, label }: { fieldRef: RefObject<HTMLTextAreaElement | null>; label: string }) {
  return (
    <textarea
      ref={fieldRef}
      aria-label={label}
      autoCapitalize="off"
      autoComplete="off"
      autoCorrect="off"
      spellCheck={false}
      enterKeyHint="go"
      // 16px: iOS zooms the page into a smaller field it focuses.
      className="pointer-events-none fixed top-0 left-0 h-8 w-8 resize-none border-0 bg-transparent p-0 text-base text-transparent caret-transparent opacity-0 outline-none"
      tabIndex={-1}
    />
  );
}
