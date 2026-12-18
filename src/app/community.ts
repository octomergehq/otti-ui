/**
 * Where the More tab's Community on Discord goes: `/discord`, which the server forwards to the edition's Discord
 * invite and counts like a public page's view. The server compiles it into the web app's build. An edition without a
 * community has none, and neither has a build without it: the More tab then shows no Community on Discord.
 */
declare const __R5D_COMMUNITY_PATH__: string | null | undefined;

export const COMMUNITY_PATH: string | null = typeof __R5D_COMMUNITY_PATH__ === "string" ? __R5D_COMMUNITY_PATH__ : null;
