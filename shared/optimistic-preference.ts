/**
 * Optimistic, latest-intent-wins writes for a small user preference.
 *
 * The displayed value changes immediately on user intent and is persisted
 * asynchronously. Authoritative state is a server receipt or snapshot carrying
 * a monotonic revision, so stale receipts and polls that raced a write cannot
 * overwrite newer state. Writes are absolute values (never toggles), are
 * serialized one at a time and coalesce to the latest intent, which also makes
 * resending after an uncertain failure safe.
 */
export type PreferenceReceipt<T> = { value: T; revision: number };
export type PreferenceView<T> = PreferenceReceipt<T> & { pending: boolean };

/** A revert of the last accepted change within this window is treated as an accidental double-click. */
export const DUPLICATE_CHANGE_GUARD_MS = 500;

export class OptimisticPreference<T> {
  private confirmed: PreferenceReceipt<T>;
  private intent?: { value: T; sequence: number };
  private sequence = 0;
  private writing = false;
  /** A failed write may still have committed; the next intent is sent even if it matches confirmed state. */
  private uncertain = false;
  private lastChange?: { at: number; previous: T };
  private readonly guardMs: number;
  private readonly now: () => number;

  constructor(private readonly options: {
    confirmed: PreferenceReceipt<T>;
    write: (value: T) => Promise<PreferenceReceipt<T>>;
    onChange: (view: PreferenceView<T>) => void;
    onError: (error: unknown, attempted: T) => void;
    guardMs?: number;
    now?: () => number;
  }) {
    this.confirmed = options.confirmed;
    this.guardMs = options.guardMs ?? DUPLICATE_CHANGE_GUARD_MS;
    this.now = options.now ?? Date.now;
  }

  /** Pending user intent overlays the last confirmed server state. */
  view(): PreferenceView<T> {
    return {
      value: this.intent ? this.intent.value : this.confirmed.value,
      revision: this.confirmed.revision,
      pending: !!this.intent,
    };
  }

  /**
   * Adopt an authoritative snapshot (for example a poll) unless it predates the
   * state already confirmed. Silent: the caller renders `view()` with the rest
   * of the snapshot, and pending intent keeps overlaying it.
   */
  observe(receipt: PreferenceReceipt<T>) {
    return this.adopt(receipt);
  }

  set(value: T) {
    const shown = this.view().value;
    if (Object.is(value, shown)) return;
    const at = this.now();
    if (this.lastChange && at - this.lastChange.at < this.guardMs && Object.is(value, this.lastChange.previous)) return;
    this.lastChange = { at, previous: shown };
    this.intent = { value, sequence: ++this.sequence };
    this.options.onChange(this.view());
    void this.flush();
  }

  private adopt(receipt: PreferenceReceipt<T>) {
    if (receipt.revision < this.confirmed.revision) return false;
    this.confirmed = { value: receipt.value, revision: receipt.revision };
    return true;
  }

  private async flush() {
    if (this.writing) return;
    this.writing = true;
    try {
      while (this.intent) {
        const attempt = this.intent;
        if (!this.uncertain && Object.is(attempt.value, this.confirmed.value)) {
          // Superseded intents converged on the confirmed value: nothing to write.
          this.intent = undefined;
          this.options.onChange(this.view());
          break;
        }
        try {
          const receipt = await this.options.write(attempt.value);
          this.uncertain = false;
          this.adopt(receipt);
          if (this.intent?.sequence === attempt.sequence) this.intent = undefined;
          this.options.onChange(this.view());
        } catch (error) {
          this.uncertain = true;
          // A newer intent is still sent: absolute writes are idempotent. Only
          // the latest intent's failure rolls back to confirmed server state.
          if (this.intent?.sequence !== attempt.sequence) continue;
          this.intent = undefined;
          this.lastChange = undefined;
          this.options.onChange(this.view());
          this.options.onError(error, attempt.value);
        }
      }
    } finally {
      this.writing = false;
    }
  }
}
