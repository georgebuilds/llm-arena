// Run, timer, and abort lifecycle controller for FightStage.
// Cancels active timers and AbortControllers immediately when a bout is
// aborted so nothing keeps running during the stage leave transition.

export interface TimerDriver {
  setTimeout(fn: () => void, ms: number): number;
  clearTimeout(id: number): void;
}

export interface FightLifecycleOptions {
  onCancel?: () => void;
  onCleanup?: () => void;
  timers?: TimerDriver;
}

export function createFightLifecycle(opts: FightLifecycleOptions = {}) {
  const driver: TimerDriver = opts.timers ?? {
    setTimeout: (fn, ms) => window.setTimeout(fn, ms),
    clearTimeout: (id) => window.clearTimeout(id),
  };

  let runSeq = 0;
  let closed = false;
  let abortCtrl: AbortController | null = null;
  const timers: number[] = [];

  function clearTimers() {
    for (const id of timers) driver.clearTimeout(id);
    timers.length = 0;
  }

  function schedule(ms: number, fn: () => void): number | null {
    if (closed) return null;
    const id = driver.setTimeout(() => {
      const idx = timers.indexOf(id);
      if (idx !== -1) timers.splice(idx, 1);
      if (closed) return;
      fn();
    }, ms);
    timers.push(id);
    return id;
  }

  function sleep(ms: number): Promise<void> {
    if (closed) return Promise.resolve();
    return new Promise<void>((resolve) => {
      const id = driver.setTimeout(() => {
        const idx = timers.indexOf(id);
        if (idx !== -1) timers.splice(idx, 1);
        resolve();
      }, ms);
      timers.push(id);
    });
  }

  function cancelActiveRun(): number {
    runSeq++;
    abortCtrl?.abort();
    abortCtrl = null;
    clearTimers();
    opts.onCancel?.();
    return runSeq;
  }

  function beginAbortable(): AbortController | null {
    if (closed) return null;
    abortCtrl?.abort();
    const ctrl = new AbortController();
    abortCtrl = ctrl;
    return ctrl;
  }

  function isActive(seq: number, signal?: AbortSignal): boolean {
    return !closed && seq === runSeq && !signal?.aborted;
  }

  function abort(emitAbort: () => void): boolean {
    if (closed) return false;
    closed = true;
    cancelActiveRun();
    opts.onCleanup?.();
    emitAbort();
    return true;
  }

  function dispose() {
    closed = true;
    cancelActiveRun();
    opts.onCleanup?.();
  }

  return {
    get closed() { return closed; },
    get runSeq() { return runSeq; },
    schedule,
    sleep,
    cancelActiveRun,
    beginAbortable,
    isActive,
    abort,
    dispose,
  };
}
