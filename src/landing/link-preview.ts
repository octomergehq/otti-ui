/**
 * The public site's link preview: the picture that posts and messages linking octomerge.dev show, and the tags that
 * name it, at its content-hashed address. A page with a picture of its own (`preview` in its text's front matter, a blog
 * post's cover) names that one instead.
 */
export const LINK_PREVIEW = {
  /** The picture's path under src/. */
  path: "/landing/assets/link-preview.jpg",
  width: 1200,
  height: 630,
  type: "image/jpeg",
  alt: "“A shared workspace for your team's coding agents.” under the octomerge wordmark, beside Otti, Octomerge's octopus, whose arms reach to laptops and a phone.",
} as const;

const escapeAttribute = (text: string) => text.replace(/[&<>"]/g, (character) => `&#${character.charCodeAt(0)};`);

/** A link preview's picture: its size in pixels, its media type and its description. */
export type LinkPreviewPicture = { width: number; height: number; type: string; alt: string };

/**
 * The `<meta>` tags that show the picture at `url`, an absolute https address: Open Graph's image with its size, type
 * and description (Facebook, LinkedIn, Slack, iMessage and most others), and X's large card with the same picture.
 * `picture` is the landing page's unless another is given (a blog post's cover).
 */
export function linkPreviewTags(url: string, picture: LinkPreviewPicture = LINK_PREVIEW): string[] {
  const address = escapeAttribute(url);
  const alt = escapeAttribute(picture.alt);
  return [
    `<meta property="og:image" content="${address}">`,
    `<meta property="og:image:width" content="${picture.width}">`,
    `<meta property="og:image:height" content="${picture.height}">`,
    `<meta property="og:image:type" content="${escapeAttribute(picture.type)}">`,
    `<meta property="og:image:alt" content="${alt}">`,
    `<meta name="twitter:card" content="summary_large_image">`,
    `<meta name="twitter:image" content="${address}">`,
    `<meta name="twitter:image:alt" content="${alt}">`,
  ];
}
