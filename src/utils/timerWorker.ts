export type TimerWorkerMessage =
  | { type: 'TICK'; remainingMs: number }
  | { type: 'DONE' };

const WORKER_SOURCE = `
let intervalId = null;
let targetEndTime = null;

function clearTick() {
  if (intervalId !== null) {
    clearInterval(intervalId);
    intervalId = null;
  }
}

function tick() {
  if (targetEndTime === null) return;
  const remainingMs = Math.max(0, targetEndTime - Date.now());
  if (remainingMs <= 0) {
    clearTick();
    targetEndTime = null;
    self.postMessage({ type: 'DONE' });
  } else {
    self.postMessage({ type: 'TICK', remainingMs });
  }
}

self.onmessage = (event) => {
  const data = event.data;
  if (!data || typeof data !== 'object') return;
  if (data.type === 'START' && typeof data.endTime === 'number') {
    clearTick();
    targetEndTime = data.endTime;
    tick();
    intervalId = setInterval(tick, 250);
  } else if (data.type === 'STOP') {
    clearTick();
    targetEndTime = null;
  }
};
`;

/**
 * Lightweight inline Web Worker countdown ticker so timers stay accurate
 * when browser tabs are throttled in the background.
 * Safely falls back to window.setInterval if Worker/Blob is unavailable.
 */
export class TimerWorkerClient {
  private worker: Worker | null = null;
  private blobUrl: string | null = null;
  private fallbackId: number | null = null;
  private onMessage: (msg: TimerWorkerMessage) => void;

  constructor(onMessage: (msg: TimerWorkerMessage) => void) {
    this.onMessage = onMessage;
    if (typeof window === 'undefined' || typeof Worker === 'undefined' || typeof Blob === 'undefined') {
      return;
    }
    try {
      const blob = new Blob([WORKER_SOURCE], { type: 'application/javascript' });
      this.blobUrl = URL.createObjectURL(blob);
      this.worker = new Worker(this.blobUrl);
      this.worker.onmessage = (event: MessageEvent<TimerWorkerMessage>) => {
        this.onMessage(event.data);
      };
      this.worker.onerror = () => {
        this.teardownWorker();
      };
    } catch {
      this.teardownWorker();
    }
  }

  private teardownWorker(): void {
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    if (this.blobUrl) {
      URL.revokeObjectURL(this.blobUrl);
      this.blobUrl = null;
    }
  }

  private clearFallback(): void {
    if (this.fallbackId !== null) {
      window.clearInterval(this.fallbackId);
      this.fallbackId = null;
    }
  }

  public start(endTime: number): void {
    if (this.worker) {
      this.clearFallback();
      this.worker.postMessage({ type: 'START', endTime });
      return;
    }
    this.clearFallback();
    const runFallback = () => {
      const remainingMs = Math.max(0, endTime - Date.now());
      if (remainingMs <= 0) {
        this.clearFallback();
        this.onMessage({ type: 'DONE' });
      } else {
        this.onMessage({ type: 'TICK', remainingMs });
      }
    };
    runFallback();
    this.fallbackId = window.setInterval(runFallback, 250);
  }

  public stop(): void {
    if (this.worker) {
      this.worker.postMessage({ type: 'STOP' });
    }
    this.clearFallback();
  }

  public destroy(): void {
    this.stop();
    this.teardownWorker();
  }
}
