/**
 * The tab's title: every page names itself, "Fix login redirect loop · Octomerge", "Models ·
 * Octomerge", with nothing between its name and the product's (no project, branch or
 * team in it). A chat's tab also says, before its name, that it needs its owner or that its agent is at work
 * (`ChatTabState`, src/app/chat/chat-tab-title.ts).
 *
 * Pages claim the title with `useDocumentTitle`; the deepest claim wins. A claim takes its place in render order, and
 * React renders a parent before its children, so a page claims over the layout around it and a sign-in gate or a
 * not-found state over the page that renders it. When a claim goes, the claim it covered shows again; with none, the
 * title is the product's name. Only pages claim, and the frames and states that replace a page's content: a view that
 * also renders in a panel, a preview or a dialog claims only where it is the page, or it would rename the page around it.
 */
import { useLayoutEffect, useState } from "react";
import { PRODUCT_NAME } from "@/app/product-name";

/** What a chat's tab says before its name: its owner is needed (`needsYou`), or its agent is at work (`running`). */
export type ChatTabState = "running" | "needsYou";

/** The marks of `ChatTabState`. Not the dot of a flagged chat in the sidebar, and not the "•" other apps show for unread. */
export const CHAT_TAB_MARKS: Readonly<Record<ChatTabState, string>> = { running: "(…)", needsYou: "(!)" };

/** A title as the tab shows it: the name (on one line), then the product's; the product's alone without a name. */
export function documentTitle(name: string | null | undefined, state?: ChatTabState | null): string {
  const named = name?.replace(/\s+/g, " ").trim();
  const title = named ? `${named} · ${PRODUCT_NAME}` : PRODUCT_NAME;
  return state ? `${CHAT_TAB_MARKS[state]} ${title}` : title;
}

/** The claims that are on screen, by their place in render order. */
const claims = new Map<number, string>();
let lastPlace = 0;

function showDeepestClaim() {
  let deepest = 0;
  let title = PRODUCT_NAME;
  for (const [place, claimed] of claims) {
    if (place > deepest) {
      deepest = place;
      title = claimed;
    }
  }
  if (document.title !== title) document.title = title;
}

/**
 * Names the tab while the calling component is on screen: `name` with the product's after it, and a chat's `state`
 * before it. `enabled: false` makes no claim (a view in a panel leaves the page's title). A name still loading is the
 * placeholder the page shows for it.
 */
export function useDocumentTitle(name: string | null | undefined, options: { state?: ChatTabState | null; enabled?: boolean } = {}) {
  const [place] = useState(() => ++lastPlace);
  const title = options.enabled === false ? null : documentTitle(name, options.state);
  useLayoutEffect(() => {
    if (title === null) return;
    claims.set(place, title);
    showDeepestClaim();
    return () => {
      claims.delete(place);
      showDeepestClaim();
    };
  }, [place, title]);
}
