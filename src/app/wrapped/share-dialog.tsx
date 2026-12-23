import { useState } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import * as SwitchPrimitive from "@radix-ui/react-switch";
import { Check, Copy, Download, Globe, Loader2, RefreshCw, Share2, X } from "lucide-react";
import { client, queryClient } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { PRODUCT_NAME } from "@/app/product-name";
import { Dialog } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { WRAPPED_CARD_COPY, WRAPPED_CARDS, type WrappedCard, type WrappedShare, type WrappedStats } from "../../../shared/wrapped";

/**
 * The dialog's buttons. It opens outside the story's frame, so it sizes them in pixels: the story's own buttons
 * (`wrapped-button`) are sized in the frame's container units, which out here would be the window's.
 */
const button =
  "inline-flex h-10 items-center justify-center gap-2 rounded-full px-4 text-sm font-semibold whitespace-nowrap transition-[background-color,color,transform,opacity] active:scale-[0.97] disabled:cursor-default disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c6f432] [&>svg]:shrink-0";
const quiet = `${button} bg-white/10 text-white hover:bg-white/15`;

/**
 * Sharing a year's Wrapped: the owner's choice to put a snapshot of it on the open web at
 * an unlisted link, with the cards they pick (all of them to start with; a card
 * switched off leaves the shared story, the summary, the pictures and the link preview, and its numbers aren't
 * stored). Project names stay out unless the owner shows them on The work; conversation names and costs are never in
 * it. Sharing again updates the snapshot at the same link; Stop sharing ends it.
 */
export function WrappedShareDialog({
  open,
  onOpenChange,
  year,
  timeZone,
  share,
  stats,
  cards,
  ownerCardHref,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  year: number;
  timeZone: string;
  share: WrappedShare | null;
  stats: WrappedStats;
  /** The cards this year's story has (the owner's), in its order: the ones to choose from. */
  cards: readonly WrappedCard[];
  /** The owner's picture of the year (wide), to download without sharing. */
  ownerCardHref: string;
}) {
  const shared = share?.published === true;
  const [hidden, setHidden] = useState<ReadonlySet<WrappedCard>>(() => new Set(share?.hiddenCards ?? []));
  const [showProjects, setShowProjects] = useState(share?.showProjects ?? false);
  const [busy, setBusy] = useState<"share" | "unshare" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const namedProjects = stats.projects.some((project) => project.kind === "project");
  const shownCount = cards.filter((card) => !hidden.has(card)).length;
  const workShown = cards.includes("work") && !hidden.has("work");
  const projectNames = showProjects && workShown;
  // The choice as a share stores it: the cards left out, in the story's order, and project names only on The work.
  const hiddenCards = WRAPPED_CARDS.filter((card) => hidden.has(card));
  const changed = Boolean(share) && (share!.showProjects !== projectNames || share!.hiddenCards.join() !== hiddenCards.join());

  const toggle = (card: WrappedCard) =>
    setHidden((current) => {
      const next = new Set(current);
      if (next.has(card)) next.delete(card);
      else next.add(card);
      return next;
    });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["getWrapped"] });
  const publish = async () => {
    setBusy("share");
    setError(null);
    try {
      await client.shareWrapped({ body: { year, tz: timeZone, showProjects: projectNames, hiddenCards } });
      await refresh();
    } catch (cause) {
      setError(apiErrorMessage(cause, "Your Wrapped couldn't be shared. Try again in a moment."));
    } finally {
      setBusy(null);
    }
  };
  const unpublish = async () => {
    setBusy("unshare");
    setError(null);
    try {
      await client.unshareWrapped({ params: { year } });
      await refresh();
    } catch (cause) {
      setError(apiErrorMessage(cause, "Sharing couldn't be stopped. Try again in a moment."));
    } finally {
      setBusy(null);
    }
  };
  const copy = (url: string) => {
    void navigator.clipboard.writeText(url).then(
      () => {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1600);
      },
      () => setError("The browser didn't allow copying: select the link and copy it yourself."),
    );
  };
  const nativeShare = typeof navigator !== "undefined" && typeof navigator.share === "function";
  const shareText = `My ${year} with my agents on ${PRODUCT_NAME}`;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm" />
        <DialogPrimitive.Content
          className="fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[92dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl border border-white/10 bg-[#0d1430] text-white shadow-2xl outline-none sm:bottom-auto sm:top-1/2 sm:-translate-y-1/2 sm:rounded-3xl"
          aria-describedby="wrapped-share-description"
        >
          <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-5 pt-6 min-[400px]:px-6">
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <DialogPrimitive.Title className="text-lg font-semibold">Share your {year} Wrapped</DialogPrimitive.Title>
                {/* For screen readers: on screen, the controls say it. */}
                <DialogPrimitive.Description id="wrapped-share-description" className="sr-only">
                  Anyone with the link sees the cards you pick, with your name and picture, without signing in. Conversation names never appear,
                  and search engines don&apos;t list it.
                </DialogPrimitive.Description>
              </div>
              <DialogPrimitive.Close className="wrapped-icon-button -mr-2 -mt-1 shrink-0 text-white" aria-label="Close">
                <X className="size-5" />
              </DialogPrimitive.Close>
            </div>

            <section className="mt-5" aria-labelledby="wrapped-share-cards">
              <h3 id="wrapped-share-cards" className="text-sm font-semibold">
                Cards on the link
              </h3>
              <div className="mt-2.5 grid grid-cols-2 gap-2">
                {cards.map((card) => {
                  const on = !hidden.has(card);
                  // The last card on stays on: a link with no card would tell nothing.
                  const last = on && shownCount === 1;
                  return (
                    <button
                      key={card}
                      type="button"
                      aria-pressed={on}
                      disabled={busy !== null || last}
                      title={last ? "Keep at least one card" : WRAPPED_CARD_COPY[card].holds}
                      onClick={() => toggle(card)}
                      className={cn(
                        "flex h-10 min-w-0 items-center gap-2 rounded-xl border px-2.5 text-left text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c6f432] disabled:cursor-default min-[400px]:gap-2.5 min-[400px]:px-3",
                        on ? "border-[#c6f432]/45 bg-[#c6f432]/10 text-white hover:bg-[#c6f432]/15" : "border-white/10 text-white/45 hover:border-white/20 hover:text-white/75",
                      )}
                    >
                      <span
                        aria-hidden
                        className={cn("flex size-4 shrink-0 items-center justify-center rounded-full border", on ? "border-[#c6f432] bg-[#c6f432] text-[#060a18]" : "border-white/30")}
                      >
                        {on ? <Check className="size-3" strokeWidth={3.5} /> : null}
                      </span>
                      <span className="truncate">{WRAPPED_CARD_COPY[card].title}</span>
                    </button>
                  );
                })}
              </div>
              {cards.includes("work") ? (
                <label
                  className={cn("mt-2 flex h-11 items-center gap-3 rounded-xl border border-white/10 bg-white/[0.04] px-3", workShown && namedProjects ? "cursor-pointer" : "opacity-50")}
                  title={!namedProjects ? "No project of yours had agent work this year" : workShown ? undefined : "Turn on The work to show project names"}
                >
                  <span className="min-w-0 flex-1 text-sm font-medium">Project names</span>
                  <SwitchPrimitive.Root
                    checked={projectNames}
                    onCheckedChange={setShowProjects}
                    disabled={busy !== null || !workShown || !namedProjects}
                    className="relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full bg-white/20 transition-colors data-[state=checked]:bg-[#c6f432] disabled:cursor-default disabled:opacity-60"
                    aria-label="Project names on The work"
                  >
                    <SwitchPrimitive.Thumb className="block size-5 translate-x-0.5 rounded-full bg-white shadow transition-transform data-[state=checked]:translate-x-[22px] data-[state=checked]:bg-[#060a18]" />
                  </SwitchPrimitive.Root>
                </label>
              ) : null}
            </section>

            {shared && share ? (
              <section className="mt-5 space-y-2" aria-label="Link">
                <div className="flex items-center gap-2">
                  <input
                    readOnly
                    value={share.url}
                    aria-label="Public link"
                    onFocus={(event) => event.currentTarget.select()}
                    className="h-10 min-w-0 flex-1 rounded-full border border-white/10 bg-black/30 px-4 font-mono text-xs text-white"
                  />
                  <button type="button" className={cn(button, "shrink-0 bg-[#c6f432] text-[#060a18] hover:bg-[#d3f75a]")} onClick={() => copy(share.url)}>
                    {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
                    {copied ? "Copied" : "Copy"}
                  </button>
                </div>
                <div className={cn("grid gap-2", nativeShare ? "grid-cols-2" : "grid-cols-3")}>
                  {nativeShare ? (
                    <button type="button" className={quiet} onClick={() => void navigator.share({ title: shareText, url: share.url }).catch(() => undefined)}>
                      <Share2 className="size-4" />
                      Share…
                    </button>
                  ) : null}
                  <a className={quiet} href={`https://x.com/intent/post?${new URLSearchParams({ text: shareText, url: share.url })}`} target="_blank" rel="noopener noreferrer">
                    Post on X
                  </a>
                  <a className={quiet} href={`https://www.linkedin.com/sharing/share-offsite/?${new URLSearchParams({ url: share.url })}`} target="_blank" rel="noopener noreferrer">
                    LinkedIn
                  </a>
                  <a className={quiet} href={share.path} target="_blank" rel="noopener">
                    Open
                  </a>
                </div>
              </section>
            ) : null}

            {error ? (
              <p role="alert" className="mt-4 text-sm text-[#ff9fb9]">
                {error}
              </p>
            ) : null}
          </div>

          <footer className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-[#0b1129] px-4 py-4 min-[400px]:gap-3 min-[400px]:px-6">
            {shared ? (
              <button type="button" className={cn(button, "-ml-2 px-2 text-white/70 hover:text-white")} disabled={busy !== null} onClick={() => void unpublish()}>
                {busy === "unshare" ? <Loader2 className="size-4 animate-spin" /> : <X className="size-4" />}
                Stop sharing
              </button>
            ) : (
              <a className={cn(button, "-ml-2 px-2 text-white/70 hover:text-white")} href={ownerCardHref} download>
                <Download className="size-4" />
                Save the picture
              </a>
            )}
            {/* A shared Wrapped whose switches differ from its snapshot: Update snapshot lights up, instead of a sentence. */}
            <button
              type="button"
              className={cn(button, "ml-auto px-5", shared && !changed ? "bg-white text-[#060a18] hover:bg-white/90" : "bg-[#c6f432] text-[#060a18] hover:bg-[#d3f75a]")}
              disabled={busy !== null}
              onClick={() => void publish()}
            >
              {busy === "share" ? <Loader2 className="size-4 animate-spin" /> : shared ? <RefreshCw className="size-4" /> : <Globe className="size-4" />}
              {shared ? "Update snapshot" : share ? "Share again" : "Create the link"}
            </button>
          </footer>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </Dialog>
  );
}
