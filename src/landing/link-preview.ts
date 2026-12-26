/**
 * The public site's link preview: the picture that posts and messages linking octomerge.dev show, and the tags that
 * name it. landing.html carries the tags as `linkPreviewTags` writes them, at the product's address
 * (`https://octomerge.dev/landing/assets/link-preview.jpg`), and the server's build rewrites the picture's path to its
 * content-hashed one, checking that the document still names it with these tags. The contact form, the legal pages,
 * the about page and the blog, which the server renders itself, write the same tags for the hashed address; a blog
 * post with a cover names its cover instead.
 */
export const LINK_PREVIEW = {
  /** Where the landing's sources name the picture. */
  path: "/landing/assets/link-preview.jpg",
  width: 1200,
  height: 630,
  type: "image/jpeg",
  alt: "The octomerge wordmark and “Your agents work on more than one machine.” over Otti, Octomerge's octopus, with an arm on each machine around it: servers at AWS, Google Cloud and Hetzner, a desktop, two laptops and a phone.",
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
