import type { McpAppDisplayMode } from "../../../../shared/mcp-apps";

export type ViewActivation = "auto" | "user";

export interface McpAppViewEntry {
  toolCallId: string;
  label: string;
  activation: ViewActivation;
  /** Opened or used by the user; never replaced by a newer automatic view. */
  pinned: boolean;
  displayMode: McpAppDisplayMode;
  /** Teardown requested; the frame removes itself once the view answered or timed out. */
  closing: boolean;
  /** Height of the view's content (inline mode), in CSS pixels. */
  height: number;
  /** Why the view cannot render; the transcript shows it with the text result. */
  failure: string | null;
}

export const DEFAULT_VIEW_HEIGHT = 240;

/**
 * Which MCP App views are live in one chat, and how they are displayed.
 *
 * Frames live in one overlay layer and never move in the DOM (moving an
 * iframe reloads it), so a view keeps running while its transcript row is
 * virtualized away or while it is fullscreen or picture-in-picture. Rows only
 * register their slot element, which the layer tracks for inline views.
 */
export class McpAppsStore {
  private entries = new Map<string, McpAppViewEntry>();
  private snapshot: ReadonlyMap<string, McpAppViewEntry> = new Map();
  private listeners = new Set<() => void>();
  private slotElements = new Map<string, HTMLElement>();
  /** Views the user closed; they never mount again on their own. */
  private dismissed = new Set<string>();

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = (): ReadonlyMap<string, McpAppViewEntry> => this.snapshot;

  private commit() {
    this.snapshot = new Map(this.entries);
    for (const listener of [...this.listeners]) listener();
  }

  private update(toolCallId: string, change: Partial<McpAppViewEntry>) {
    const entry = this.entries.get(toolCallId);
    if (!entry) return;
    this.entries.set(toolCallId, { ...entry, ...change });
    this.commit();
  }

  wasDismissed(toolCallId: string): boolean {
    return this.dismissed.has(toolCallId);
  }

  /**
   * Mount a view. An automatic mount is the current run's latest view: it
   * replaces the previous automatic view unless the user pinned that one or
   * moved it out of the transcript.
   */
  activate(toolCallId: string, activation: ViewActivation, label: string) {
    const existing = this.entries.get(toolCallId);
    if (existing && !existing.closing) {
      if (activation === "user" && !existing.pinned) this.update(toolCallId, { pinned: true });
      return;
    }
    if (activation === "auto" && this.dismissed.has(toolCallId)) return;
    if (activation === "user") this.dismissed.delete(toolCallId);
    if (activation === "auto") {
      for (const entry of this.entries.values()) {
        if (entry.activation === "auto" && !entry.pinned && entry.displayMode === "inline" && !entry.closing)
          this.entries.set(entry.toolCallId, { ...entry, closing: true });
      }
    }
    this.entries.set(toolCallId, {
      toolCallId,
      label,
      activation,
      pinned: activation === "user",
      displayMode: "inline",
      closing: false,
      height: existing?.height ?? DEFAULT_VIEW_HEIGHT,
      failure: null,
    });
    this.commit();
  }

  /** Ask the view to tear down; `remove` follows once it answered. */
  close(toolCallId: string, options: { dismiss?: boolean } = {}) {
    if (options.dismiss) this.dismissed.add(toolCallId);
    const entry = this.entries.get(toolCallId);
    if (!entry || entry.closing) return;
    this.update(toolCallId, { closing: true });
  }

  remove(toolCallId: string) {
    if (!this.entries.delete(toolCallId)) return;
    this.commit();
  }

  pin(toolCallId: string) {
    const entry = this.entries.get(toolCallId);
    if (entry && !entry.pinned) this.update(toolCallId, { pinned: true });
  }

  /** Switch a view's display mode; one picture-in-picture view at a time. */
  setDisplayMode(toolCallId: string, mode: McpAppDisplayMode): McpAppDisplayMode {
    const entry = this.entries.get(toolCallId);
    if (!entry || entry.closing) return entry?.displayMode ?? "inline";
    if (mode === "pip" || mode === "fullscreen") {
      for (const other of this.entries.values()) {
        if (other.toolCallId !== toolCallId && other.displayMode === mode) this.entries.set(other.toolCallId, { ...other, displayMode: "inline" });
      }
    }
    this.entries.set(toolCallId, { ...entry, displayMode: mode, pinned: entry.pinned || mode !== "inline" });
    this.commit();
    return mode;
  }

  setHeight(toolCallId: string, height: number) {
    const entry = this.entries.get(toolCallId);
    const rounded = Math.max(0, Math.round(height));
    if (entry && entry.height !== rounded) this.update(toolCallId, { height: rounded });
  }

  setFailure(toolCallId: string, failure: string | null) {
    const entry = this.entries.get(toolCallId);
    if (entry && entry.failure !== failure) this.update(toolCallId, { failure });
  }

  /** The call's output arrived with the server's own names. */
  setLabel(toolCallId: string, label: string) {
    const entry = this.entries.get(toolCallId);
    if (entry && entry.label !== label) this.update(toolCallId, { label });
  }

  registerSlot(toolCallId: string, element: HTMLElement | null) {
    if (element) this.slotElements.set(toolCallId, element);
    else this.slotElements.delete(toolCallId);
  }

  slot(toolCallId: string): HTMLElement | null {
    return this.slotElements.get(toolCallId) ?? null;
  }

  /** Close every view (the chat is going away). */
  closeAll() {
    let changed = false;
    for (const entry of this.entries.values()) {
      if (!entry.closing) {
        this.entries.set(entry.toolCallId, { ...entry, closing: true });
        changed = true;
      }
    }
    if (changed) this.commit();
  }
}
