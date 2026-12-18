/**
 * The product's name: what people read, as the server's edition names it
 * ("Octomerge"), and the wordmark that spells it: "octo" with an accented "merge".
 * The server compiles both into the app and the admin app from its edition,
 * like the legal pages; a build without them names the product r5d, its
 * internal name, without an accent.
 *
 * Every text a person reads that names the product goes through PRODUCT_NAME.
 * The tools are Octomerge's commands in every edition (otti, otti-worker,
 * otti-browser). Storage keys and identifiers keep r5d,
 * and texts meant for agents name the product r5d.
 */
declare const __R5D_PRODUCT_NAME__: string | undefined;
declare const __R5D_PRODUCT_WORDMARK__: { base: string; accent: string } | undefined;

export const PRODUCT_NAME: string = typeof __R5D_PRODUCT_NAME__ === "string" ? __R5D_PRODUCT_NAME__ : "r5d";

/** The wordmark's parts: the base in the text's colour, then the accent in cyan; without an accent, the name. */
export const PRODUCT_WORDMARK: { base: string; accent: string } =
  typeof __R5D_PRODUCT_WORDMARK__ === "object" && __R5D_PRODUCT_WORDMARK__ !== null ? __R5D_PRODUCT_WORDMARK__ : { base: PRODUCT_NAME, accent: "" };
