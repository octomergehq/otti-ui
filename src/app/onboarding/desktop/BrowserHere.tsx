/** This computer's Google Chrome for agents, in the setup inside the desktop app: one button installs and starts the
 * browser client, which the app runs. Without Google Chrome it says so, and where to get it. */
import { useEffect, useRef, type ReactNode } from "react";
import { Chromium, ExternalLink } from "lucide-react";
import { queryClient } from "@/api/client";
import { chromeMissing } from "@/app/desktop/clients";
import { useDesktopCapability } from "@/app/desktop/state";
import { Button } from "@/components/ui/button";
import { Callout, STEP_BUTTON } from "../onboarding-ui";
import { StartTasks, Trouble, TryAgain, useFollowed } from "./parts";
import type { SetupHere } from "./setup-here";

const CHROME_URL = "https://www.google.com/chrome/";

/** Whether the browser will be there without anything more from the person: allowed, and on its way or running. */
export const browserComing = (here: SetupHere): boolean => ["installing", "starting", "running"].includes(here.browser.phase);

/** `skip`: the button that leaves the step without it, beside the one that connects it. */
export function BrowserHere({ here, skip }: { here: SetupHere; skip: ReactNode }) {
  const { phase, status, problem, start } = here.browser;
  // An app from before it opens Chrome as soon as the browser starts.
  const whenNeeded = useDesktopCapability("chrome-when-needed");
  const followed = useFollowed(phase);
  const before = useRef(phase);
  useEffect(() => {
    if (phase === "running" && before.current !== "running") for (const key of ["getUserBrowsers", "getUserBrowser"]) void queryClient.invalidateQueries({ queryKey: [key] });
    before.current = phase;
  }, [phase]);

  const tasks = { label: "Connecting Google Chrome", asks: here.asks, phase, takes: "a minute", last: whenNeeded ? "Connect Google Chrome" : "Open Google Chrome" };
  if (phase === "running" && followed)
    return (
      <StartTasks
        {...tasks}
        done={whenNeeded ? "Connected. It opens when an agent needs it, in violet windows of its own" : "Connected, with a profile of its own: sign in to a site there, and agents can use it"}
      />
    );
  if (phase === "running")
    return (
      <Callout tone="ok" role="status" title="Google Chrome is connected">
        <p>{whenNeeded ? "It opens when an agent needs it, in violet windows of its own." : "It has a profile of its own: sign in to a site there, and agents can use it."}</p>
      </Callout>
    );
  if (phase === "asking" || phase === "installing" || phase === "starting") return <StartTasks {...tasks} />;
  if (chromeMissing(status))
    return (
      <Trouble
        title="Google Chrome isn't installed on this computer"
        actions={
          <>
            <Button asChild variant="outline" size="sm" className={STEP_BUTTON}>
              <a href={CHROME_URL} target="_blank" rel="noopener noreferrer">
                Get Google Chrome
                <ExternalLink aria-hidden />
              </a>
            </Button>
            <TryAgain onClick={start} />
            {skip}
          </>
        }
      >
        <p>Install it, then try again.</p>
      </Trouble>
    );
  if (phase === "failed")
    return (
      <Trouble
        title="Google Chrome didn't connect"
        actions={
          <>
            <TryAgain onClick={start} />
            {skip}
          </>
        }
      >
        <p className="select-text break-words">{problem}</p>
      </Trouble>
    );
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button type="button" size="lg" disabled={phase !== "off"} className={STEP_BUTTON} onClick={start}>
        <Chromium aria-hidden />
        Connect Google Chrome
      </Button>
      {skip}
    </div>
  );
}
