/**
 * Back and Forward inside the desktop app, whose window has no buttons for them as a browser has: at the start of every
 * page's top bar on a wide window, before the name of what the page shows. A phone's layout has its way back there
 * (`BackButton`).
 *
 * There is one pair for all pages, which the app's header holds (ProductNavbar). It stands over the bar of the page shown,
 * which keeps room for it (`BackForwardRoom`), and not in it: each page brings a bar of its own, and with it the button would
 * go that the pointer or the focus is on, in the middle of several steps.
 *
 * A step is one of the app's own (navigation/app-history.ts), so Back ends at the first page that the window opened with. The
 * app's View menu has both as well, with the keys that the buttons name.
 */
import { ChevronLeft, ChevronRight, type LucideIcon } from "lucide-react";
import { isApplePlatform } from "@/app/chat/chat-sidebar/shortcuts";
import { stepBack, stepForward } from "@/app/navigation/app-history";
import { useSteps } from "@/app/navigation/use-app-history";

type Keys = { label: string; aria: string };
const MAC_KEYS = { back: { label: "⌘[", aria: "Meta+[" }, forward: { label: "⌘]", aria: "Meta+]" } } as const;
const OTHER_KEYS = { back: { label: "Alt+←", aria: "Alt+ArrowLeft" }, forward: { label: "Alt+→", aria: "Alt+ArrowRight" } } as const;

function StepButton({ icon: Icon, name, keys, leads, onStep }: { icon: LucideIcon; name: string; keys: Keys; /** There is a page to go to. */ leads: boolean; onStep: () => void }) {
  return (
    <button
      type="button"
      aria-label={name}
      aria-keyshortcuts={keys.aria}
      title={`${name} (${keys.label})`}
      // aria-disabled, not disabled: the button keeps the focus where the steps end.
      aria-disabled={!leads || undefined}
      onClick={() => leads && onStep()}
      className="pointer-events-auto flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 aria-disabled:cursor-default aria-disabled:opacity-35 aria-disabled:hover:bg-transparent aria-disabled:hover:text-muted-foreground"
    >
      <Icon className="size-4.5" aria-hidden="true" />
    </button>
  );
}

export function BackForward() {
  const steps = useSteps();
  const keys = isApplePlatform() ? MAC_KEYS : OTHER_KEYS;
  return (
    // Laid out as the bar under it is, so that on a Mac titlebar.css moves both clear of the window's buttons.
    <div className="absolute left-[var(--app-sidebar-width)] top-0 z-10 hidden h-12 items-center px-4 md:flex">
      <div className="-ml-2 flex">
        <StepButton icon={ChevronLeft} name="Back" keys={keys.back} leads={steps.back} onStep={() => stepBack()} />
        <StepButton icon={ChevronRight} name="Forward" keys={keys.forward} leads={steps.forward} onStep={stepForward} />
      </div>
    </div>
  );
}

/** The room for them at the start of a page's bar. On a Mac the bar moves the window, and of two that overlap the later one
 * counts: this one leaves the clicks on them alone. */
export function BackForwardRoom() {
  return (
    <div data-header-part="fixed" aria-hidden="true" className="shrink-0">
      <div data-desktop-no-drag="" className="-ml-2 h-8 w-16" />
    </div>
  );
}
