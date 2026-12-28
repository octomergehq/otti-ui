/**
 * The top of the setup in a browser on a Mac or a Linux computer: the desktop app, which sets this computer up with one
 * button per step, where the page can only show commands. The steps below it are the way without the app. Not on a phone, on Windows, whose app can't hold projects, or
 * where the installation publishes no app.
 */
import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PRODUCT_NAME } from "@/app/product-name";
import { STEP_BUTTON } from "../onboarding-ui";

/** The server's links to the newest package for each platform. */
const DOWNLOADS = "/download/otti-desktop/";
type Architecture = "arm" | "x86";
/** What most people on such a computer want, and what the others do. `detail` says who the first is for, where the link
 * beside it doesn't. */
type Package = { file: string; detail?: string; other: { file: string; label: string } };
const PACKAGES = {
  mac: {
    arm: { file: "mac-arm64.dmg", other: { file: "mac-x64.dmg", label: "For a Mac with Intel" } },
    x86: { file: "mac-x64.dmg", other: { file: "mac-arm64.dmg", label: "For Apple silicon" } },
  },
  linux: {
    x86: { file: "linux-amd64.deb", detail: ".deb for Debian and Ubuntu", other: { file: "linux-x86_64.AppImage", label: "AppImage for Fedora, Arch and others" } },
    arm: { file: "linux-arm64.deb", detail: ".deb for Debian and Ubuntu", other: { file: "linux-arm64.AppImage", label: "AppImage for Fedora, Arch and others" } },
  },
} satisfies Record<string, Record<Architecture, Package>>;
const PLATFORM_NAMES = { mac: "Mac", linux: "Linux" } as const;
/** The processor where the browser doesn't tell: what most of them have. */
const USUAL: Record<keyof typeof PACKAGES, Architecture> = { mac: "arm", linux: "x86" };

export type AppOffer = { platform: keyof typeof PACKAGES; architecture: Architecture };

/** The computer this browser runs on, when the app can connect it. An iPad says it is a Mac, but has a touch screen. */
function thisPlatform(): AppOffer["platform"] | null {
  if (typeof navigator === "undefined") return null;
  const agent = navigator.userAgent;
  if (/Macintosh/.test(agent)) return navigator.maxTouchPoints > 1 ? null : "mac";
  return /Linux/.test(agent) && !/Android/.test(agent) ? "linux" : null;
}

/** The computer's processor, where the browser says it: Chrome does when asked, Firefox on Linux in its user agent. */
async function thisArchitecture(): Promise<Architecture | null> {
  const data = (navigator as { userAgentData?: { getHighEntropyValues?: (hints: string[]) => Promise<{ architecture?: string }> } }).userAgentData;
  const { architecture } = (await data?.getHighEntropyValues?.(["architecture"]).catch(() => null)) ?? {};
  return architecture === "arm" || architecture === "x86" ? architecture : /aarch64|arm64/.test(navigator.userAgent) ? "arm" : null;
}

/** The app to offer here, or null: while `wanted` is false, on another computer, and where the server has none. */
export function useAppOffer(wanted: boolean): AppOffer | null {
  const platform = thisPlatform();
  const offer = useQuery({
    queryKey: ["desktopAppOffer"],
    queryFn: async (): Promise<AppOffer | null> => {
      // The links lead on to the release's files; a server without them answers that there is no such page.
      const { type } = await fetch(`${DOWNLOADS}release.json`, { method: "HEAD", redirect: "manual" });
      return platform && type === "opaqueredirect" ? { platform, architecture: (await thisArchitecture()) ?? USUAL[platform] } : null;
    },
    enabled: wanted && platform !== null,
    staleTime: Infinity,
    retry: false,
  });
  return wanted ? (offer.data ?? null) : null;
}

/** What to do with a downloaded file. The setup then goes on in the app. */
function nextStep(file: string): string {
  if (file.endsWith(".dmg")) return `Open the downloaded file and drag ${PRODUCT_NAME} to Applications. Then open it and sign in: the setup goes on there.`;
  if (file.endsWith(".deb")) return `Open the downloaded file to install ${PRODUCT_NAME}. Then open it and sign in: the setup goes on there.`;
  return "Make the downloaded file executable, open it and sign in: the setup goes on there.";
}

/** The app first, with `children`, the prompt for a coding harness, right under it. */
export function AppDownload({ offer: { platform, architecture }, children }: { offer: AppOffer; children: ReactNode }) {
  const app: Package = PACKAGES[platform][architecture];
  const [downloaded, setDownloaded] = useState<string | null>(null);
  const computer = platform === "mac" ? "Mac" : "computer";
  return (
    <section aria-label="Set up with the desktop app" className="mt-5 min-w-0 space-y-3.5 rounded-xl border bg-card p-4 sm:p-5">
      <div className="space-y-0.5">
        <h2 className="text-sm font-semibold leading-snug">Set up this {computer} with the desktop app</h2>
        <p className="text-[13px] leading-relaxed text-muted-foreground">It connects your agents and this {computer}, without a terminal.</p>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Button asChild size="lg" className={STEP_BUTTON}>
          <a href={`${DOWNLOADS}${app.file}`} onClick={() => setDownloaded(app.file)}>
            <Download aria-hidden />
            Download {PRODUCT_NAME} for {PLATFORM_NAMES[platform]}
          </a>
        </Button>
        {app.detail ? <span className="text-sm text-muted-foreground">{app.detail}</span> : null}
        <a href={`${DOWNLOADS}${app.other.file}`} onClick={() => setDownloaded(app.other.file)} className="text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground">
          {app.other.label}
        </a>
      </div>
      {downloaded ? (
        <p role="status" className="text-sm">
          {nextStep(downloaded)}
        </p>
      ) : null}
      <p aria-hidden className="flex items-center gap-3 text-xs text-muted-foreground">
        <span className="h-px flex-1 bg-border" />
        or
        <span className="h-px flex-1 bg-border" />
      </p>
      {children}
    </section>
  );
}
