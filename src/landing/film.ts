/**
 * The launch film on the landing page: the tour, 1:10, which the cover beside the headline, the hero's button and the
 * footer's link open in the page's player. Its files are on media.octomerge.dev, the public R2 bucket
 * `octomerge-media-public`; the page's module names them from here, and the server's policy lets the page play them.
 * The captions come from the server itself, which counts each play by where it was started.
 */
export const FILM_MEDIA_ORIGIN = "https://media.octomerge.dev";

/** The captions, which web serves uncached (`?from=` names the entry point): one file for both cuts. */
export const FILM_CAPTIONS_PATH = "/landing/film/tour.en.vtt";

/** Where a play was started: the cover beside the headline, the hero's button below 1280 px, the footer's link. */
export const FILM_ENTRIES = ["picture", "button", "footer"] as const;
export type FilmEntry = (typeof FILM_ENTRIES)[number];

export type FilmSource = { path: string; type: string; bytes: number };

/**
 * Each cut's files on media.octomerge.dev: the player lists them as `<source>`s, and a browser plays the first whose
 * type it can. AV1 first, then H.264, both with AAC sound (Chrome, Edge and Firefox AV1; Safari AV1 on devices with
 * an AV1 decoder, else H.264: Safari doesn't play Opus in MP4). Last the AV1
 * file with Opus sound, for browsers without an AAC decoder (Chromium builds with open codecs only): every browser
 * that plays AAC stops at an earlier source. The 16:9 cut plays everywhere but on phones held upright, which get the
 * 9:16 cut. A file's name carries its content's hash: a new encode is a new file, served immutable for a year
 * (each encode writes these lines; the Opus files in use are the AV1 files of 2026-11-25).
 */
export const FILM_SOURCES: { landscape: readonly FilmSource[]; portrait: readonly FilmSource[] } = {
  landscape: [
    { path: "/films/octomerge-tour-16x9-1080p-av1-b2b3d6c68f03.mp4", type: 'video/mp4; codecs="av01.0.08M.08, mp4a.40.2"', bytes: 7869037 },
    { path: "/films/octomerge-tour-16x9-1080p-avc-2f8187c71ae7.mp4", type: 'video/mp4; codecs="avc1.640029, mp4a.40.2"', bytes: 16049529 },
    { path: "/films/octomerge-tour-16x9-1080p-av1-8d27c562056a.mp4", type: 'video/mp4; codecs="av01.0.08M.08, opus"', bytes: 7665128 },
  ],
  portrait: [
    { path: "/films/octomerge-tour-9x16-720p-av1-4d93325ec76f.mp4", type: 'video/mp4; codecs="av01.0.05M.08, mp4a.40.2"', bytes: 4995054 },
    { path: "/films/octomerge-tour-9x16-720p-avc-f94f43b3e13c.mp4", type: 'video/mp4; codecs="avc1.64001f, mp4a.40.2"', bytes: 8225572 },
    { path: "/films/octomerge-tour-9x16-720p-av1-9bf60ff58ddf.mp4", type: 'video/mp4; codecs="av01.0.05M.08, opus"', bytes: 4791145 },
  ],
};

/** The file the footer's link opens where the page's module doesn't run: the 16:9 cut in H.264, which every browser
 * plays (the build checks that landing.html names it). */
export const FILM_FALLBACK = FILM_SOURCES.landscape.find((source) => source.type.includes("avc1"))!;
