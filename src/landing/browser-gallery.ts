/**
 * The six Browser films on media.octomerge.dev, the public R2 bucket `octomerge-media-public`. Each lives under a
 * name with the first 12 hex digits of its SHA-256 and is served immutable for a year. The bucket is where they live:
 * the repository keeps only their posters, in src/landing/assets/browser-gallery/.
 *
 * This is the one list of them. The landing page's Browser section (app.js) and the setup checklist's Browser step
 * (src/app/onboarding/steps/BrowserGallery.tsx) both play them from here; their posters come from the bundle, on
 * the product's own origin.
 *
 * To change a film: render its loop beside the posters (git-ignored) and upload it to the bucket; the upload prints
 * these lines. The server's build refuses a rendered loop whose hash isn't its name's, and a poster without a film here
 * or a film without a poster.
 */
import { FILM_MEDIA_ORIGIN } from "./film";

/** Each film's path on media.octomerge.dev, by the name its tab's `data-film` gives. */
export const GALLERY_FILM_PATHS = {
  takeover: "/landing/browser/takeover-4505c1698301.mp4",
  "port-forward": "/landing/browser/port-forward-d2020cc159ef.mp4",
  "signed-in": "/landing/browser/signed-in-b6334063a067.mp4",
  "not-blocked": "/landing/browser/not-blocked-a1c2b743c1ac.mp4",
  debug: "/landing/browser/debug-1822af3b4e75.mp4",
  automate: "/landing/browser/automate-018811fde1dd.mp4",
} as const;

export type GalleryFilm = keyof typeof GALLERY_FILM_PATHS;

/** Where a film with this name and content hash lives in the bucket. */
export const galleryFilmPath = (name: string, hash: string) => `/landing/browser/${name}-${hash}.mp4`;

/** A film's address, for the page's `<video>`. */
export const galleryFilmUrl = (film: GalleryFilm) => `${FILM_MEDIA_ORIGIN}${GALLERY_FILM_PATHS[film]}`;
