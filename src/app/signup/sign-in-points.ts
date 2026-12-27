/**
 * The selling points the sign-in card shows under its heading, one line at a
 * time.
 *
 * Each line is one thing the product does, in the landing page's words: they
 * are cut from that page's answers and headings (src/landing/landing.html), so
 * a change to one is a change to both; but a line says "chat", as the app
 * does, where that page says "session". The card shows them only where the
 * server's edition has that landing page, which the server's build compiles
 * in: another edition's sign-in page, and a build without the constant, keep
 * the tagline alone.
 *
 * No line names the product or anyone else's. One that names the product
 * takes the name from PRODUCT_NAME (src/app/product-name.ts); one that names a
 * coding agent brings the landing page's trademark line with it.
 */
declare const __R5D_LANDING_PAGE__: boolean | undefined;

/** Whether the sign-in card shows the selling points: where the edition has the landing page they come from. */
export const SIGN_IN_POINTS_SHOWN: boolean = typeof __R5D_LANDING_PAGE__ === "boolean" ? __R5D_LANDING_PAGE__ : false;

/** What the card says under its heading where it shows no selling points, and what it comes to rest on once they have played. */
export const SIGN_IN_TAGLINE = "Agents on your machines, with your models.";

/**
 * One line each, of 46 to 60 characters: as long as the tagline's two rows in
 * the card, at every width from 320 px up, so the block they share is full
 * whichever of them shows. A no-break space keeps two words on one row where
 * the rows would otherwise part them ("one / proposes", "browser / tab").
 */
export const SIGN_IN_POINTS: readonly string[] = [
  "Your agents work day and night, on a machine you leave on.",
  "Any model per message: one\u00a0proposes, one pushes back.",
  "When one agent hits its limit, continue the work in another.",
  "A branch for every sub-agent, on any machine you connect.",
  "Read the shared chat behind a teammate's pull request.",
  "Take over an agent's browser\u00a0tab from your phone.",
];
