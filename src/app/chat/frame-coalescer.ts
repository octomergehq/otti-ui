export interface FrameScheduler {
  request(callback: () => void): number;
  cancel(id: number): void;
}

export function createLatestFrameCoalescer<T>(scheduler: FrameScheduler, commit: (value: T) => void) {
  let pending: T | undefined;
  let frameId: number | null = null;

  return {
    schedule(value: T) {
      pending = value;
      frameId ??= scheduler.request(() => {
        frameId = null;
        if (pending === undefined) return;
        const latest = pending;
        pending = undefined;
        commit(latest);
      });
    },
    cancel() {
      if (frameId !== null) scheduler.cancel(frameId);
      frameId = null;
      pending = undefined;
    },
  };
}
