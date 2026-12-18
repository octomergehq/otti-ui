/**
 * The Browser step's gallery: six short films of what agents do with a browser of
 * the person's own, one at a time, with a tab for each. They are the landing page's films: muted loops of about ten
 * seconds that end where they begin, which both play from
 * media.octomerge.dev in byte ranges (src/landing/browser-gallery.ts names them). Their posters are
 * src/landing/assets/browser-gallery, served from the app's own origin.
 *
 * The films play one after another while the gallery is on screen and the page is visible, and the chosen tab fills
 * as its film plays. Pause stops them, and a tab chosen while paused shows its film's poster. With reduced motion
 * nothing plays until the person presses Play. A film fades in over the one before once it plays, so the picture is
 * never blank between two films.
 */
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { Bug, CircleDot, KeyRound, Mail, Pause, Play, ShieldCheck, Waypoints, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { galleryFilmUrl, type GalleryFilm } from "../../../landing/browser-gallery";
import takeoverPoster from "../../../landing/assets/browser-gallery/takeover.webp";
import portForwardPoster from "../../../landing/assets/browser-gallery/port-forward.webp";
import signedInPoster from "../../../landing/assets/browser-gallery/signed-in.webp";
import notBlockedPoster from "../../../landing/assets/browser-gallery/not-blocked.webp";
import debugPoster from "../../../landing/assets/browser-gallery/debug.webp";
import automatePoster from "../../../landing/assets/browser-gallery/automate.webp";

type Film = { id: GalleryFilm; label: string; icon: LucideIcon; title: string; text: string; video: string; poster: string };

/** The films, in the order they play; each one's title and text are its caption, as the landing page's gallery shows it. */
const FILMS: readonly Film[] = [
  {
    id: "takeover",
    label: "Take over",
    icon: CircleDot,
    title: "Take over any tab, live.",
    text: "From your phone or any device. Done hands it back to the agent.",
    video: galleryFilmUrl("takeover"),
    poster: takeoverPoster,
  },
  {
    id: "port-forward",
    label: "Port forward",
    icon: Waypoints,
    title: "Every worker's localhost, in one browser.",
    text: "Agents forward their dev servers to your own browser, then click through what they built.",
    video: galleryFilmUrl("port-forward"),
    poster: portForwardPoster,
  },
  {
    id: "signed-in",
    label: "Signed in",
    icon: KeyRound,
    title: "Sign in once. Agents use your sessions.",
    text: "A browser profile of its own, on your computer. Agents never see your passwords.",
    video: galleryFilmUrl("signed-in"),
    poster: signedInPoster,
  },
  {
    id: "not-blocked",
    label: "Not blocked",
    icon: ShieldCheck,
    title: "Treated like you, not like a bot.",
    text: "Agents work in your own browser at home, so sites that refuse data-centre browsers just load.",
    video: galleryFilmUrl("not-blocked"),
    poster: notBlockedPoster,
  },
  {
    id: "debug",
    label: "Debug",
    icon: Bug,
    title: "Debug with what DevTools sees.",
    text: "Agents inspect elements, read console errors with their stack traces and verify the fix.",
    video: galleryFilmUrl("debug"),
    poster: debugPoster,
  },
  {
    id: "automate",
    label: "Automate",
    icon: Mail,
    title: "Hand off the busywork.",
    text: "In sites you're signed in to, agents read and sort mail, answer it and file invoices.",
    video: galleryFilmUrl("automate"),
    poster: automatePoster,
  },
];

const prefersReducedMotion = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

export function BrowserGallery() {
  const id = useId();
  const [index, setIndex] = useState(0);
  // Whether the films play: Pause and Play set it; with reduced motion they wait for Play.
  const [playing, setPlaying] = useState(() => !prefersReducedMotion());
  // Whether the person can see the gallery: on screen, in a visible page. Out of sight the film pauses.
  const [seen, setSeen] = useState(true);
  // Whether the chosen film's video plays and has faded in; until then the film before it (`under`) or its poster
  // shows beneath it.
  const [ready, setReady] = useState(false);
  const [under, setUnder] = useState<number | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const underRef = useRef<HTMLVideoElement | null>(null);
  const barRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const film = FILMS[index]!;
  const live = playing && seen;

  const choose = (next: number) => {
    const target = (next + FILMS.length) % FILMS.length;
    if (target === index) return;
    // While the films play, the one showing stays beneath the next until it fades in; paused, the poster shows.
    setUnder(playing && ready ? index : null);
    setReady(false);
    setIndex(target);
  };

  // Out of sight: off screen, or the page hidden.
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    let onScreen = true;
    const update = () => setSeen(onScreen && document.visibilityState === "visible");
    const observer = new IntersectionObserver(([entry]) => {
      onScreen = !!entry?.isIntersecting;
      update();
    }, { threshold: 0.25 });
    observer.observe(root);
    document.addEventListener("visibilitychange", update);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", update);
    };
  }, []);

  // The chosen film plays while live; a browser that refuses to start it (an autoplay policy, Low Power Mode) shows
  // Play instead. A play that a pause or another film interrupted is no refusal.
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (live)
      video.play().catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "NotAllowedError") setPlaying(false);
      });
    else video.pause();
  }, [index, live]);

  // The film beneath doesn't play, and once the chosen one has faded in over it (300 ms), it goes.
  useEffect(() => {
    underRef.current?.pause();
  }, [under]);
  useEffect(() => {
    if (!ready || under === null) return;
    const timer = setTimeout(() => setUnder(null), 350);
    return () => clearTimeout(timer);
  }, [ready, under]);

  // The chosen tab fills as its film plays: a scale on the compositor, set from the video's clock each frame.
  useEffect(() => {
    barRefs.current.forEach((bar, position) => {
      if (bar && position !== index) bar.style.transform = "scaleX(0)";
    });
    if (!live) return;
    let frame = 0;
    const tick = () => {
      const video = videoRef.current;
      const bar = barRefs.current[index];
      if (video && bar && video.duration) bar.style.transform = `scaleX(${Math.min(1, video.currentTime / video.duration)})`;
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [index, live]);

  // The next film's poster, so it's there if the person pauses on it.
  useEffect(() => {
    const image = new Image();
    image.src = FILMS[(index + 1) % FILMS.length]!.poster;
  }, [index]);

  const onTabKey = (event: KeyboardEvent<HTMLButtonElement>) => {
    const moves: Record<string, number> = { ArrowRight: index + 1, ArrowDown: index + 1, ArrowLeft: index - 1, ArrowUp: index - 1, Home: 0, End: FILMS.length - 1 };
    const next = moves[event.key];
    if (next === undefined) return;
    event.preventDefault();
    const target = (next + FILMS.length) % FILMS.length;
    choose(target);
    tabRefs.current[target]?.focus();
  };

  const muted = (video: HTMLVideoElement | null) => {
    // The attribute as well as the property: some browsers allow a muted video to play by itself only with both.
    if (video) {
      video.muted = true;
      video.defaultMuted = true;
    }
  };

  const tabId = (position: number) => `${id}-tab-${position}`;
  const panelId = `${id}-panel`;
  const captionId = `${id}-caption`;
  const underFilm = under === null ? null : FILMS[under]!;

  return (
    <div ref={rootRef} className="min-w-0 space-y-3">
      <div className="overflow-hidden rounded-xl bg-[#070b14] shadow-sm ring-1 ring-black/10 dark:ring-white/10">
        <div id={panelId} role="tabpanel" aria-labelledby={tabId(index)} aria-describedby={captionId} className="relative aspect-video">
          <img src={film.poster} alt="" decoding="async" className="absolute inset-0 size-full object-cover" />
          {/* The chosen film, then the one beneath it: by their films' keys, so the film that was chosen stays the
              same element, on its last frame, while the next fades in over it. */}
          {playing || ready ? (
            <video
              key={film.id}
              ref={(video) => {
                muted(video);
                videoRef.current = video;
              }}
              aria-hidden
              src={film.video}
              preload="auto"
              playsInline
              disablePictureInPicture
              disableRemotePlayback
              onPlaying={() => setReady(true)}
              onEnded={() => choose(index + 1)}
              className={cn(
                "absolute inset-0 z-[2] size-full object-cover transition-opacity duration-300 motion-reduce:transition-none",
                ready ? "opacity-100" : "opacity-0",
              )}
            />
          ) : null}
          {underFilm ? (
            <video
              key={underFilm.id}
              ref={(video) => {
                muted(video);
                underRef.current = video;
              }}
              aria-hidden
              src={underFilm.video}
              playsInline
              disablePictureInPicture
              disableRemotePlayback
              className="absolute inset-0 z-[1] size-full object-cover"
            />
          ) : null}
          <button
            type="button"
            onClick={() => setPlaying((value) => !value)}
            aria-label={playing ? "Pause the films" : "Play the films"}
            title={playing ? "Pause" : "Play"}
            className="absolute right-2 bottom-2 z-[3] flex size-11 items-center justify-center rounded-lg bg-slate-950/60 text-slate-100 backdrop-blur-sm transition-colors outline-none hover:bg-slate-950/80 focus-visible:ring-2 focus-visible:ring-cyan-400 md:size-8"
          >
            {playing ? <Pause aria-hidden className="size-4" /> : <Play aria-hidden className="size-4" />}
          </button>
        </div>
        {/* Each tab draws its top and left edge; the grid's first column's left edge is outside the frame. */}
        <div role="tablist" aria-label="What agents do with your browser" className="-ml-px grid grid-cols-3 sm:grid-cols-6">
          {FILMS.map((item, position) => {
            const chosen = position === index;
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                ref={(tab) => {
                  tabRefs.current[position] = tab;
                }}
                id={tabId(position)}
                type="button"
                role="tab"
                aria-selected={chosen}
                aria-controls={panelId}
                tabIndex={chosen ? 0 : -1}
                onClick={() => choose(position)}
                onKeyDown={onTabKey}
                className={cn(
                  "relative flex min-h-11 min-w-0 flex-col items-start gap-1.5 border-t border-l border-white/[0.07] px-3 pt-3 pb-2.5 text-left text-xs font-medium outline-none transition-colors focus-visible:bg-white/[0.08] focus-visible:ring-2 focus-visible:ring-cyan-400 focus-visible:ring-inset sm:text-[13px]",
                  chosen ? "bg-white/[0.05] text-slate-50" : "text-slate-400 hover:text-slate-200",
                )}
              >
                <span
                  aria-hidden
                  ref={(bar) => {
                    barRefs.current[position] = bar;
                  }}
                  className="absolute inset-x-0 top-0 h-0.5 origin-left scale-x-0 bg-cyan-400"
                />
                <Icon aria-hidden className={cn("size-4 shrink-0", chosen ? "text-cyan-300" : "text-slate-500")} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>
      <p id={captionId} className="min-h-10 text-sm text-muted-foreground">
        <span className="font-medium text-foreground">{film.title}</span> {film.text}
      </p>
    </div>
  );
}
