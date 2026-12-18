/**
 * A view shown beside a chat has the panel's head over it: its icon and name, Expand and Close (`BranchViewPanel`).
 * Code puts its whole toolbar there instead of rows of its own: its files button and open file in place of the view's
 * name (`title`), its file actions before Expand (`actions`). Git puts its views and the branch Compare compares with in place of the name (`title`) and Refresh
 * before Expand (`actions`); its tabs stay in a bar under the head (repository-toolbar.tsx), which a commit open in place of Compare's list takes
 * instead. The head gives them those elements (null until
 * laid out); on the Code and Git pages there is no head, and the view keeps a toolbar row of its own.
 */
export type PanelHeadSlots = { title: HTMLElement | null; actions: HTMLElement | null };

/** A control in the panel's head: a ghost icon button of Expand's and Close's size (`Button variant="ghost" size="icon"`). */
export const PANEL_HEAD_BUTTON = "size-8 text-muted-foreground";
