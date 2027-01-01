/**
 * What the composer says in the desktop app while no computer of the account can take a message: one button connects this
 * computer, as the setup's step does, and the notice follows that until the computer is in the account's list. `elsewhere`
 * is what it says in a browser, and in an app whose own can't hold a chat.
 */
import type { ReactNode } from "react";
import { Link } from "@richie-router/react";
import { Button } from "@/components/ui/button";
import { ChatBanner } from "@/app/chat/chat-banner";
import { gitMissing } from "@/app/onboarding/desktop/client-log";
import { useSetupHere } from "@/app/onboarding/desktop/setup-here";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { inDesktop } from "./bridge";
import { FirstPlaceSelect, placeToChoose } from "./client-place";
import { useDesktopInfo } from "./state";
import { folderToChoose, WorkerFolderLine } from "./worker-folder";

/** The button in a notice over the composer. */
export const COMPOSER_ACTION = "h-6 px-2 text-xs";

export function NoComputerNotice({ elsewhere }: { elsewhere: ReactNode }) {
  const info = useDesktopInfo();
  const here = useSetupHere();
  if (inDesktop && !info) return null;
  if (!here?.keepsProjects) return elsewhere;

  const { phase, status, problem, run, start } = here.worker;
  if (phase === "reading") return null;
  if (!here.fullAccess)
    return (
      <ComposerNotice text="The app isn't allowed to run agents on this computer.">
        <Button asChild size="sm" className={COMPOSER_ACTION}>
          <Link to={APP_ROUTE_PATHS.settingsThisComputer} hash="sign-in">
            Allow it
          </Link>
        </Button>
      </ComposerNotice>
    );
  if (gitMissing(problem) || (phase !== "off" && gitMissing(run)))
    return (
      <ComposerNotice text="Git is missing on this computer.">
        <Button asChild size="sm" className={COMPOSER_ACTION}>
          <Link to={APP_ROUTE_PATHS.onboarding} hash="host">
            See what to do
          </Link>
        </Button>
      </ComposerNotice>
    );
  if (phase === "asking") return <ChatBanner type="info" role="status" message="Choose Allow in the question on your screen." />;
  if (phase === "installing" || phase === "starting" || phase === "running") return <ChatBanner type="info" role="status" message="Connecting this computer, which takes a minute or two." />;
  const failed = phase === "failed", text = failed ? `This computer didn't connect.${problem ? ` ${problem}` : ""}` : "Your agents need a computer to work on.";
  return (
    <ComposerNotice
      text={
        folderToChoose(status) || placeToChoose(status) ? (
          <>
            {text}
            <FirstPlaceSelect small className="my-1" />
            <WorkerFolderLine small status={status} className="mt-0.5" />
          </>
        ) : (
          text
        )
      }
    >
      <Button type="button" size="sm" className={COMPOSER_ACTION} disabled={phase === "stopping"} onClick={start}>
        {failed ? "Try again" : "Use this computer"}
      </Button>
    </ComposerNotice>
  );
}

/** What stands in the way of a message, over the composer, with what to do about it. */
export function ComposerNotice({ text, children }: { text: ReactNode; children: ReactNode }) {
  return <ChatBanner type="warning" message={text} action={{ label: "", onClick: () => undefined, reactNode: children }} />;
}
