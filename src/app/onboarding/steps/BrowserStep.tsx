/**
 * The Browser step (optional): the browser client on the computer the
 * user works on, installed as the server names a new browser's install
 * (`connect` of `GET /user/browser`, whatever the account's browsers run),
 * and the browser appearing here when it connects. Skipping asks first, in
 * place of the footer. The page polls the account's browsers while this step
 * is open. The step opens with the gallery of what agents do with the browser
 * (BrowserGallery). Its words name no platform: the browser runs on macOS,
 * Linux and Windows, with the same commands.
 *
 * Where the account has a connected macOS worker, the step offers "On
 * <label>": the Mac that worker runs on, whose sign-in already allows the
 * browser (a worker's Full access includes Browser access). That choice
 * shows only the install and `start`, which uses
 * the sign-in the worker saved there; the paired sign-in is one click away for
 * a Mac that turns out not to be signed in. "Another computer" is the path for
 * any other computer: the install, `otti-browser auth`, paired with this page
 * so its code is approved in place, and `start`. It takes no name: the browser
 * is named by its computer.
 *
 * Inside the desktop app the step is this computer's Google Chrome first,
 * which the app connects with one button (desktop/BrowserHere.tsx), and those
 * commands are for another computer, one step further away.
 */
import { useId, useState, type ReactNode } from "react";
import { ArrowRight, Cpu, Globe, Laptop, LaptopMinimal, LogIn } from "lucide-react";
import { api } from "@/api/client";
import { Button } from "@/components/ui/button";
import { formatPlatform, hostInfoString, installCommandNames, signInCommand } from "@/app/settings/machines/client-info";
import { pairedCommand, PairedSignInApproval, useDevicePairing } from "@/app/components/PairedSignIn";
import { machineReadNow, observedLiveness } from "../../../../shared/external-freshness";
import type { AccountBrowser, AccountWorker, OnboardingFacts } from "../onboarding-state";
import { ChoiceCard, CommandSteps, FoundList, NameCode, StatusCard, STEP_BUTTON, StepFooter, StepLead, type CommandStep } from "../onboarding-ui";
import type { StepContext } from "../step-context";
import { PRODUCT_NAME } from "@/app/product-name";
import { BrowserHere } from "../desktop/BrowserHere";
import { NO_NEED_TO_WAIT, OtherWays } from "../desktop/parts";
import type { SetupHere } from "../desktop/setup-here";
import { BrowserGallery } from "./BrowserGallery";

/** A browser by its machine's name, as Settings → Browser names it. */
export const browserName = (browser: AccountBrowser) => hostInfoString(browser.hostInfo, "hostname") ?? browser.label;
export const chromeVersionOf = (browser: AccountBrowser) => browser.identity?.chromiumVersion ?? hostInfoString(browser.hostInfo, "chromiumVersion");

/** The account's default browser (what new chats use), else the one seen last. */
export function shownBrowser(browsers: readonly AccountBrowser[]): AccountBrowser | null {
  return browsers.find((browser) => browser.default) ?? [...browsers].sort((a, b) => Date.parse(b.heartbeatAt ?? "") - Date.parse(a.heartbeatAt ?? ""))[0] ?? null;
}

/**
 * The account's workers on a Mac whose sign-in allows the browser: a worker
 * signs in with Full access, and so does a remote that isn't restricted.
 * Connected ones, and `keep` while it is the one chosen.
 */
function macWorkers(facts: OnboardingFacts, keep: string | null): AccountWorker[] {
  const now = machineReadNow(facts.workers?.serverTime, facts.workersRead);
  return (facts.workers?.workers ?? []).filter(
    (worker) =>
      hostInfoString(worker.hostInfo, "platform") === "darwin" &&
      (!worker.remote || worker.remote.access === "full") &&
      (observedLiveness(worker, now) !== "disconnected" || worker.label === keep),
  );
}

/** "Another computer": the path with the paired sign-in. */
const ANOTHER_COMPUTER = "";

/** The browser the step shows: how it is connected now. */
function useShownBrowser(ctx: StepContext) {
  const payload = ctx.facts.browsers;
  // As of the list's read, as the composer's browser menu judges it.
  const now = machineReadNow(payload?.serverTime, ctx.facts.browsersRead);
  const browser = shownBrowser(payload?.browsers ?? []);
  return { browser, liveness: browser ? observedLiveness(browser, now) : null };
}

export function BrowserStep({ ctx }: { ctx: StepContext }) {
  const { browser, liveness } = useShownBrowser(ctx);
  const skipped = !!ctx.facts.progress.skipped.browser;
  const { here } = ctx;
  const underWay = !!here && ["asking", "installing", "starting", "running"].includes(here.browser.phase);
  const onItsWay = here?.browser.phase === "installing" || here?.browser.phase === "starting";
  const skip = (
    <Button type="button" variant="outline" className={STEP_BUTTON} onClick={() => ctx.next({ skipped: { browser: true } })}>
      Skip for now
    </Button>
  );

  const lead = browser ? (
    liveness === "disconnected" ? (
      <>
        <strong>
          Your browser on <NameCode>{browserName(browser)}</NameCode> is disconnected.
        </strong>{" "}
        Start it again on that computer, and agents can use it.
      </>
    ) : (
      <>
        <strong>
          Your browser on <NameCode>{browserName(browser)}</NameCode> is connected.
        </strong>{" "}
        Agents open pages in it whenever a task needs one, and you see the same Chrome they use.
      </>
    )
  ) : skipped ? (
    <>
      <strong>Skipped for now.</strong> Connect a browser whenever you want agents to open local apps or pages you&apos;re signed in to. Settings → Browser has it later too.
    </>
  ) : (
    <>
      <strong>Optional.</strong> Agents get a Chrome profile of their own on your computer, for local apps and pages you&apos;re signed in to.
    </>
  );

  return (
    <div className="min-w-0 space-y-5">
      {here ? <ChromeHere ctx={ctx} here={here} skip={browser || skipped ? null : skip} /> : <StepLead>{lead}</StepLead>}
      {here ? null : (
        <>
          <BrowserGallery />
          <BrowserCommands ctx={ctx} />
        </>
      )}

      <StepFooter onBack={ctx.back} hint={onItsWay && !browser ? NO_NEED_TO_WAIT : undefined}>
        {browser || underWay ? (
          <Button type="button" variant={here?.browser.phase === "asking" ? "ghost" : "default"} className={STEP_BUTTON} onClick={() => ctx.next()}>
            Continue
            <ArrowRight aria-hidden />
          </Button>
        ) : skipped ? (
          <Button type="button" variant="outline" className={STEP_BUTTON} onClick={() => ctx.next()}>
            Continue
          </Button>
        ) : here ? null : (
          skip
        )}
      </StepFooter>
    </div>
  );
}

/** The step inside the desktop app: this computer's Google Chrome, or another computer's by its commands. */
function ChromeHere({ ctx, here, skip }: { ctx: StepContext; here: SetupHere; skip: ReactNode }) {
  const [others, setOthers] = useState(false);
  return (
    <>
      <StepLead>Agents can open web pages in a Google Chrome of their own on this computer, and you can watch.</StepLead>
      <BrowserHere here={here} skip={skip} />
      <BrowserGallery />
      <OtherWays summary="Use another computer's browser" open={others} onOpenChange={setOthers}>
        <BrowserCommands ctx={ctx} />
      </OtherWays>
    </>
  );
}

/** The commands that connect a computer's browser, and the browser once it is there. */
function BrowserCommands({ ctx }: { ctx: StepContext }) {
  const id = useId();
  const browserQuery = api.getUserBrowser.useQuery({ queryKey: ["getUserBrowser"], queryData: {} });
  // A new browser's commands, whatever the account's browsers run.
  const commands = browserQuery.data?.status === 200 ? (browserQuery.data.payload.connect ?? null) : null;
  // The commands the install gives the computer; the workers' install says the same until the browser's loads.
  const names = installCommandNames(commands ?? ctx.facts.workers);
  const { browser, liveness } = useShownBrowser(ctx);
  // Where it runs: the label of a Mac worker, or ANOTHER_COMPUTER; null until the person chooses, when the first Mac worker is the choice.
  const [choice, setChoice] = useState<string | null>(null);
  // On a worker's Mac, the paired sign-in waits behind a click.
  const [signInShown, setSignInShown] = useState(false);
  const macs = macWorkers(ctx.facts, choice || null);
  const where = choice ?? macs[0]?.label ?? ANOTHER_COMPUTER;
  const onWorkerMac = where !== ANOTHER_COMPUTER && macs.some((worker) => worker.label === where);
  const showSignIn = !onWorkerMac || signInShown;
  const pairing = useDevicePairing({ client: "r5d-browser" }, { enabled: showSignIn });

  const chrome = browser ? chromeVersionOf(browser) : null;
  const platform = browser ? formatPlatform(browser.hostInfo) : null;

  const install: CommandStep = { title: "Install the browser client", command: commands?.installCommand ?? null, label: "install command", note: "Needs Google Chrome, Bun and npm." };
  const signIn: CommandStep = {
    title: onWorkerMac ? `Sign in on ${where}` : "Sign in on this computer",
    command: pairedCommand(signInCommand("browser", names), pairing),
    label: "sign-in command",
    note: "It shows a code, which appears below: pick it there and approve. It works once, for 15 minutes. A computer has one sign-in: one that runs your worker asks at most to add Browser access.",
  };
  const start: CommandStep = {
    title: "Start it",
    command: commands?.startCommand ?? null,
    label: "start command",
    note:
      onWorkerMac && !signInShown ? (
        <>
          It uses the sign-in the worker saved on this Mac, so there&apos;s nothing to approve. A worker started with its own{" "}
          <code className="font-mono">--config</code> needs the same <code className="font-mono">--config</code> here. It opens its own Chrome profile; keep it running
          while agents work, and Ctrl+C disconnects it and leaves Chrome open.
        </>
      ) : (
        "It opens its own Chrome profile. Keep it running while agents work; Ctrl+C disconnects it and leaves Chrome open."
      ),
  };
  const steps = showSignIn ? [install, signIn, start] : [install, start];

  return (
    <div className="min-w-0 space-y-5">
      {macs.length ? (
        <fieldset className="min-w-0 space-y-2">
          <legend className="mb-2 text-sm font-semibold">Which computer&apos;s browser?</legend>
          <p className="text-xs text-muted-foreground">On the computer you use every day: you see the same Chrome agents use, and websites see your own connection.</p>
          {macs.map((worker) => (
            <ChoiceCard
              key={worker.id}
              name={`${id}-where`}
              value={worker.label}
              checked={onWorkerMac && where === worker.label}
              onSelect={() => {
                setChoice(worker.label);
                setSignInShown(false);
              }}
              icon={Laptop}
              title={
                <>
                  On <NameCode>{worker.label}</NameCode>
                </>
              }
            >
              The Mac your worker <NameCode>{worker.label}</NameCode> runs on{formatPlatform(worker.hostInfo) ? ` (${formatPlatform(worker.hostInfo)})` : ""}. Its sign-in
              already allows the browser: install it and start it, with nothing to approve.
            </ChoiceCard>
          ))}
          <ChoiceCard name={`${id}-where`} value="another" checked={!onWorkerMac} onSelect={() => setChoice(ANOTHER_COMPUTER)} icon={LaptopMinimal} title="Another computer">
            A computer without your worker: sign it in with a code you approve here, then start its browser.
          </ChoiceCard>
        </fieldset>
      ) : (
        <div className="flex min-w-0 gap-3 rounded-lg border bg-card px-3 py-3">
          <Laptop aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          <p className="min-w-0 text-sm">
            <span className="block font-medium">Run it on the computer you use every day</span>
            <span className="block text-muted-foreground">
              You see the same Chrome agents use, and websites see your own connection. Keep it on while agents work.
            </span>
          </p>
        </div>
      )}

      <CommandSteps label={onWorkerMac ? `Commands to run on ${where}` : "Commands to run on your computer"} steps={steps} />

      {onWorkerMac && !signInShown ? (
        <p className="flex min-w-0 flex-wrap items-center gap-x-1 text-xs text-muted-foreground">
          <span>
            If <code className="font-mono">start</code> says this Mac isn&apos;t signed in,
          </span>
          <Button type="button" variant="link" size="sm" className="h-auto min-h-11 px-0 text-xs md:min-h-0" onClick={() => setSignInShown(true)}>
            sign it in with a code you approve here
          </Button>
        </p>
      ) : null}

      {showSignIn ? <PairedSignInApproval pairing={pairing} /> : null}

      {browser && liveness ? (
        <StatusCard
          tone={liveness === "connected" ? "ok" : liveness === "stale" ? "warn" : "muted"}
          title={
            <>
              Your browser on <NameCode>{browserName(browser)}</NameCode> {liveness === "connected" ? "is connected" : liveness === "stale" ? "is not responding" : "is disconnected"}
            </>
          }
        >
          {liveness === "disconnected" ? (
            <p>Run the start command on that computer again, and it reconnects here.</p>
          ) : (
            <>
              <p>What {PRODUCT_NAME} found:</p>
              <FoundList
                items={[
                  ...(chrome ? [{ icon: Globe, term: "Chrome", value: `Google Chrome ${chrome}` }] : []),
                  ...(platform ? [{ icon: Cpu, term: "System", value: platform }] : []),
                  { icon: LogIn, term: "Profile", value: "Its own Chrome profile: sign in to sites there, and the sign-ins stay when it restarts" },
                ]}
              />
              <p>Keep <code className="font-mono">start</code> running while agents work.</p>
            </>
          )}
        </StatusCard>
      ) : (
        <StatusCard tone="waiting" title="Waiting for your browser">
          <p>
            {onWorkerMac && !signInShown ? (
              <>
                Run the commands on <NameCode>{where}</NameCode>. Once it starts, it appears here.
              </>
            ) : (
              "Run the commands on your computer. Once you approve its sign-in and start it, it appears here."
            )}
          </p>
        </StatusCard>
      )}
    </div>
  );
}
