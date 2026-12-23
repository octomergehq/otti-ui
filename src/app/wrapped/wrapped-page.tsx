import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Download, Globe, Loader2, RotateCcw } from "lucide-react";
import { api } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { useDocumentTitle } from "@/app/document-title";
import { entryMark, rewriteAddress, stepBack } from "@/app/navigation/app-history";
import { PRODUCT_NAME, PRODUCT_WORDMARK } from "@/app/product-name";
import { SignInButtons } from "@/app/sign-in";
import { browserTimeZone } from "@/app/usage/format";
import { authClient } from "@/platform-lib/auth-client";
import { isWrappedCard, WRAPPED_PATH } from "../../../shared/wrapped";
import { WrappedShareDialog } from "./share-dialog";
import { buildWrappedSlides } from "./slides";
import { WrappedMark, WrappedStory } from "./story";
import { ensureWrappedFonts } from "./wrapped-fonts";

function yearFromAddress(): number | undefined {
  if (typeof window === "undefined") return undefined;
  const value = Number(new URLSearchParams(window.location.search).get("year"));
  return Number.isInteger(value) && value >= 2000 && value <= 9999 ? value : undefined;
}

/** Back to where the person came from in the app, else to its start. */
function leave() {
  if (entryMark().step > 0) return stepBack();
  const sameOrigin = (() => {
    try {
      return Boolean(document.referrer) && new URL(document.referrer).origin === window.location.origin;
    } catch {
      return false;
    }
  })();
  if (sameOrigin && window.history.length > 1) window.history.back();
  else window.location.assign("/");
}

/** Wrapped's own screen around a message: loading, signing in, a failure. */
export function WrappedScreen({ children }: { children: ReactNode }) {
  useEffect(() => ensureWrappedFonts(), []);
  return (
    <div className="wrapped">
      <div aria-hidden className="wrapped-backdrop" style={{ backgroundColor: "#1b1f4a" }} />
      <div className="wrapped-frame wrapped-grain" style={{ background: "#060a18" }}>
        <div className="absolute inset-0 z-[1] flex flex-col items-center justify-center gap-[5cqw] px-[8cqw] text-center">{children}</div>
      </div>
    </div>
  );
}

/**
 * The owner's Wrapped (`/wrapped`): their year as of now, in their time zone, told as a story, with
 * sharing it and saving its picture at the end. `?year=` opens another year with recorded work.
 */
export function WrappedPage() {
  const session = authClient.useSession();
  const timeZone = useMemo(() => browserTimeZone(), []);
  const [year, setYear] = useState<number | undefined>(yearFromAddress);
  const [shareOpen, setShareOpen] = useState(false);
  const [round, setRound] = useState(0);
  const query = api.getWrapped.useQuery({
    queryKey: ["getWrapped", year ?? "default", timeZone],
    queryData: { query: { tz: timeZone, ...(year ? { year } : {}) } },
    enabled: Boolean(session.data),
    refetchOnWindowFocus: false,
  });
  const data = query.data?.status === 200 ? query.data.payload : null;
  useDocumentTitle(data ? `Wrapped ${data.year}` : "Wrapped");

  const chooseYear = (next: number) => {
    setYear(next);
    const url = new URL(window.location.href);
    url.searchParams.set("year", String(next));
    rewriteAddress(`${url.pathname}${url.search}${url.hash}`);
  };

  const slides = useMemo(() => {
    if (!data) return null;
    const ownerCardHref = `/api/wrapped/card.jpg?${new URLSearchParams({ year: String(data.year), tz: timeZone, format: "story" })}`;
    const introExtra =
      data.years.length > 1 || !data.complete ? (
        <div className="space-y-[3cqw]" data-wrapped-interactive>
          {data.years.length > 1 ? (
            <div className="flex flex-wrap gap-[2cqw]" role="group" aria-label="Year">
              {data.years.map((candidate) => (
                <button
                  key={candidate}
                  type="button"
                  aria-pressed={candidate === data.year}
                  onClick={() => chooseYear(candidate)}
                  className={`wrapped-button min-h-9 px-[4cqw] text-sm ${candidate === data.year ? "bg-white text-[#060a18]" : "bg-white/10 text-white hover:bg-white/20"}`}
                >
                  {candidate}
                </button>
              ))}
            </div>
          ) : null}
          {!data.complete ? <p className="text-[clamp(12px,3.4cqw,15px)] text-white/70">Older conversations are still being counted: the numbers may still grow.</p> : null}
        </div>
      ) : undefined;
    const shared = data.share?.published === true;
    const summaryActions =
      data.stats.totals.steps === 0 ? (
        <a className="wrapped-button bg-[#c6f432] text-[#060a18]" href="/chat/new">
          Start a chat
        </a>
      ) : (
        <>
          <button type="button" className="wrapped-button bg-[#c6f432] text-[#060a18]" onClick={() => setShareOpen(true)}>
            <Globe className="size-4" />
            {shared ? "Shared: manage" : "Share"}
          </button>
          <a className="wrapped-button bg-white/10 text-white hover:bg-white/20" href={ownerCardHref} download>
            <Download className="size-4" />
            Save image
          </a>
          <button
            type="button"
            className="wrapped-button w-11 bg-white/10 px-0 text-white hover:bg-white/20"
            onClick={() => setRound((value) => value + 1)}
            aria-label="Replay"
            title="Replay"
          >
            <RotateCcw className="size-4" />
          </button>
        </>
      );
    return buildWrappedSlides(data.stats, { audience: "owner", person: data.person, productName: PRODUCT_NAME, wordmark: PRODUCT_WORDMARK, introExtra, summaryActions });
  }, [data, timeZone]);
  // The cards this year's story has: the ones its owner chooses from when sharing it.
  const cards = useMemo(() => (slides ?? []).map((slide) => slide.id).filter(isWrappedCard), [slides]);

  if (session.isPending) {
    return (
      <WrappedScreen>
        <Loader2 aria-label="Loading" className="size-8 animate-spin text-white/70" />
      </WrappedScreen>
    );
  }
  if (!session.data) {
    return (
      <WrappedScreen>
        <WrappedMark wave className="size-[28cqw]" />
        <h1 className="wrapped-display text-[11cqw] font-[900] leading-[0.95]">Your year, wrapped.</h1>
        <p className="text-[clamp(14px,4.4cqw,19px)] text-white/75">Sign in to see what your agents did this year.</p>
        <div className="w-full max-w-xs">
          <SignInButtons returnTo={WRAPPED_PATH} buttonClassName="border-white/20 bg-white/5 text-white hover:bg-white/10" />
        </div>
      </WrappedScreen>
    );
  }
  if (!data || !slides) {
    return (
      <WrappedScreen>
        {query.isError ? (
          <>
            <WrappedMark className="size-[24cqw] opacity-80" />
            <p className="text-[clamp(14px,4.4cqw,19px)] text-white/80">{apiErrorMessage(query.error, "Your Wrapped couldn't be put together just now.")}</p>
            <button type="button" className="wrapped-button bg-white text-[#060a18]" onClick={() => void query.refetch()}>
              Try again
            </button>
          </>
        ) : (
          <>
            <WrappedMark wave className="size-[28cqw]" />
            <p className="wrapped-mono text-[3.2cqw] uppercase tracking-[0.2em] text-white/70">Merging your year…</p>
          </>
        )}
      </WrappedScreen>
    );
  }
  const ownerWideCard = `/api/wrapped/card.jpg?${new URLSearchParams({ year: String(data.year), tz: timeZone, format: "og" })}`;
  return (
    <>
      <WrappedStory key={`${data.year}:${round}`} slides={slides} title={`Wrapped ${data.year}`} onClose={leave} />
      <WrappedShareDialog
        key={data.share?.id ?? "unshared"}
        open={shareOpen}
        onOpenChange={setShareOpen}
        year={data.year}
        timeZone={timeZone}
        share={data.share}
        stats={data.stats}
        cards={cards}
        ownerCardHref={ownerWideCard}
      />
    </>
  );
}
