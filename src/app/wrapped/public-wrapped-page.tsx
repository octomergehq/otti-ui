import { useMemo, useState } from "react";
import { ArrowRight, Download, RotateCcw, Sparkles } from "lucide-react";
import { api } from "@/api/client";
import { useDocumentTitle } from "@/app/document-title";
import { PRODUCT_NAME, PRODUCT_WORDMARK } from "@/app/product-name";
import { authClient } from "@/platform-lib/auth-client";
import { signInUrl } from "../../../shared/signup";
import { WRAPPED_PATH } from "../../../shared/wrapped";
import { buildWrappedSlides } from "./slides";
import { WrappedMark, WrappedStory } from "./story";
import { WrappedScreen } from "./wrapped-page";

/**
 * A shared Wrapped (`/wrapped/<id>`): anyone with the link sees its snapshot as a story, signed in or
 * not, and is offered their own at the end. Its owner, signed in, is offered to manage the share instead.
 */
export function PublicWrappedPage({ shareId }: { shareId: string }) {
  const session = authClient.useSession();
  const [round, setRound] = useState(0);
  const query = api.getPublicWrapped.useQuery({
    queryKey: ["getPublicWrapped", shareId],
    queryData: { params: { shareId } },
    retry: false,
    refetchOnWindowFocus: false,
  });
  const me = api.getCurrentUser.useQuery({ queryKey: ["getCurrentUser"], queryData: {}, enabled: Boolean(session.data) });
  const data = query.data?.status === 200 ? query.data.payload : null;
  const myHandle = me.data?.status === 200 ? String(me.data.payload.handle ?? "") : "";
  const mine = Boolean(data && myHandle && data.person.handle.toLowerCase() === myHandle.toLowerCase());
  useDocumentTitle(data ? `${data.person.name}'s ${data.share.year} Wrapped` : "Wrapped");

  const slides = useMemo(() => {
    if (!data) return null;
    const download = `${data.cardPath}&${new URLSearchParams({ format: "story", download: "1" })}`;
    const summaryActions = (
      <>
        {mine ? (
          <a className="wrapped-button bg-[#c6f432] text-[#060a18]" href={`${WRAPPED_PATH}?year=${data.share.year}`}>
            Manage sharing
            <ArrowRight className="size-4" />
          </a>
        ) : session.data ? (
          <a className="wrapped-button bg-[#c6f432] text-[#060a18]" href={WRAPPED_PATH}>
            <Sparkles className="size-4" />
            See your own Wrapped
          </a>
        ) : (
          <a className="wrapped-button bg-[#c6f432] text-[#060a18]" href={signInUrl({ returnTo: WRAPPED_PATH })}>
            <Sparkles className="size-4" />
            Get your own Wrapped
          </a>
        )}
        <a className="wrapped-button bg-white/10 text-white hover:bg-white/20" href={download}>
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
        {!session.data ? (
          <a className="w-full text-center text-[clamp(12px,3.2cqw,14px)] text-white/70 underline-offset-4 hover:underline" href="/">
            What is {PRODUCT_NAME}?
          </a>
        ) : null}
      </>
    );
    return buildWrappedSlides(data.stats, {
      audience: "public",
      person: data.person,
      productName: PRODUCT_NAME,
      wordmark: PRODUCT_WORDMARK,
      summaryActions,
      hiddenCards: data.share.hiddenCards,
    });
  }, [data, mine, session.data]);

  if (!data || !slides) {
    return (
      <WrappedScreen>
        {query.isError ? (
          <>
            <WrappedMark className="size-[24cqw] opacity-80" />
            <h1 className="wrapped-display text-[9cqw] font-[900] leading-[0.95]">This Wrapped isn&apos;t shared.</h1>
            <p className="text-[clamp(14px,4.2cqw,18px)] text-white/75">Its owner may have stopped sharing it, or the link is mistyped.</p>
            <a className="wrapped-button bg-[#c6f432] text-[#060a18]" href={session.data ? WRAPPED_PATH : signInUrl({ returnTo: WRAPPED_PATH })}>
              <Sparkles className="size-4" />
              {session.data ? "See your own Wrapped" : "Get your own Wrapped"}
            </a>
          </>
        ) : (
          <>
            <WrappedMark wave className="size-[28cqw]" />
            <p className="wrapped-mono text-[3.2cqw] uppercase tracking-[0.2em] text-white/70">Unwrapping…</p>
          </>
        )}
      </WrappedScreen>
    );
  }
  return (
    <WrappedStory
      key={round}
      slides={slides}
      title={`${data.person.name.trim().split(/\s+/)[0] || data.person.handle}'s ${data.share.year} Wrapped`}
      onClose={() => window.location.assign(session.data ? WRAPPED_PATH : "/")}
      closeLabel={session.data ? "Close" : `Go to ${PRODUCT_NAME}`}
    />
  );
}
