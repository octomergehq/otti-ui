import { Component } from "react";
import { getDocumentScrollPosition, type ScrollPosition } from "./auto-scroll-state";
import { movePage } from "./move-page";

/**
 * Keeps the page where it is while a render of the transcript changes it.
 *
 * WebKit can lay out a page with query containers (the transcript is one) in the middle of a change: when something
 * outside of them changes in the same render, what the render took out of a container is gone by then, and what it put in
 * isn't there yet. For that moment the page is shorter, and at the chat's end the browser moves it up into its range, for
 * good. So "Working…" in the place of "Starting agent" took the reader who followed the chat a line away from its end,
 * and the scroll event that came of it counted as their own: the chat no longer followed.
 *
 * Nobody scrolls while a render changes the page. If it is as long as before and yet further up, its place is put back,
 * before the paint. (A shorter page may have lost that place, or have gone up with it: a notice above the transcript
 * went.) It is the first thing in the transcript, so that what moves the page on purpose as it renders comes after it.
 */
export class PagePlace extends Component<object, object, ScrollPosition> {
  override getSnapshotBeforeUpdate() {
    return getDocumentScrollPosition();
  }

  override componentDidUpdate(_props: object, _state: object, before: ScrollPosition) {
    const now = getDocumentScrollPosition();
    if (now.top < before.top && now.height >= before.height) movePage(before.top);
  }

  override render() {
    return null;
  }
}
