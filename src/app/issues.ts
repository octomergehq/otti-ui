/**
 * Where people report a problem with the product: the edition's public issue tracker's new-issue page, which the
 * More tab's Report a problem opens. The server compiles it into the web app's build:
 * https://github.com/octomergehq/octomerge/issues/new/choose on octomerge.dev. An edition without one has none, and
 * neither has a build without it: the More tab then offers only the manual.
 */
declare const __R5D_ISSUES_URL__: string | null | undefined;

export const ISSUES_URL: string | null = typeof __R5D_ISSUES_URL__ === "string" ? __R5D_ISSUES_URL__ : null;
