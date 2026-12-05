/**
 * Runs learner Python with Pyodide inside a dedicated Web Worker, loaded lazily on the first run.
 *
 * Why a MODULE worker built from a Blob (and not `new Worker(new URL('./x.ts', import.meta.url))`):
 * the worker only needs a dynamic `import()` of Pyodide from the jsDelivr CDN, so it has no module to
 * bundle. A Blob worker never goes through Vite's worker pipeline, so it behaves the same under
 * `vite` dev and `vite build` (no worker output format to configure, no `@vite-ignore` dynamic
 * import of a remote ESM URL inside an IIFE worker bundle). The cost is that the worker source is
 * a plain JavaScript string below, kept deliberately tiny: everything else lives in TypeScript.
 *
 * Safety: the main thread arms a 5 s timer once Python has started running the code. On timeout the
 * worker is terminated (this is the only way to stop `while True: pass` without SharedArrayBuffer)
 * and a fresh one is created on the next run.
 */

export const PYODIDE_VERSION = '314.0.8';
const PYODIDE_BASE = `https://cdn.jsdelivr.net/pyodide/v${PYODIDE_VERSION}/full/`;
export const RUN_TIMEOUT_MS = 5000;

// Plain JS, runs in the worker. Loads Pyodide once, then for each message: runs `source` in a fresh
// namespace, evaluates `runner` in the same namespace and posts its value (a JSON string) back.
const WORKER_SOURCE = `
let pyodidePromise = null;
self.onmessage = async (event) => {
  const { id, source, runner } = event.data;
  let py;
  try {
    if (!pyodidePromise) {
      pyodidePromise = (async () => {
        // Verified in the browser on 2026-12-05: importScripts of pyodide.js fails in a classic
        // worker for this Pyodide version, while a module worker importing pyodide.mjs works.
        const mod = await import('${PYODIDE_BASE}pyodide.mjs');
        return await mod.loadPyodide({ indexURL: '${PYODIDE_BASE}' });
      })();
    }
    py = await pyodidePromise;
  } catch (err) {
    pyodidePromise = null;
    self.postMessage({ id, type: 'loadError', message: String((err && err.message) || err) });
    return;
  }
  self.postMessage({ id, type: 'started' });
  let ns = null;
  try {
    ns = py.globals.get('dict')();
    py.runPython(source, { globals: ns });
    const json = py.runPython(runner, { globals: ns });
    self.postMessage({ id, type: 'result', json: String(json) });
  } catch (err) {
    self.postMessage({
      id,
      type: 'error',
      message: String((err && err.message) || err),
      isRangeError: err instanceof RangeError,
    });
  } finally {
    try { if (ns) ns.destroy(); } catch (e) { /* the interpreter may be unusable after a stack overflow */ }
  }
};
`;

export type RunValue = number | string;

export type RunOutcome =
  | { kind: 'values'; values: RunValue[] }
  | { kind: 'pythonError'; lastLine: string; recursion: boolean }
  | { kind: 'timeout' }
  | { kind: 'loadError'; message: string };

export type RunPhase = 'loading' | 'running';

type WorkerMessage =
  | { id: number; type: 'started' }
  | { id: number; type: 'result'; json: string }
  | { id: number; type: 'error'; message: string; isRangeError: boolean }
  | { id: number; type: 'loadError'; message: string };

/** Last non-empty line of a Python traceback, e.g. "NameError: name 'x' is not defined". */
function lastLineOf(message: string): string {
  const lines = message.split('\n').map((l) => l.trim()).filter((l) => l.length > 0);
  return lines.length > 0 ? lines[lines.length - 1] : message.trim();
}

export class PythonRunner {
  private worker: Worker | null = null;
  private blobUrl: string | null = null;
  private loaded = false;
  private nextId = 1;

  private ensureWorker(): Worker {
    if (this.worker) return this.worker;
    this.blobUrl = URL.createObjectURL(new Blob([WORKER_SOURCE], { type: 'text/javascript' }));
    this.worker = new Worker(this.blobUrl, { type: 'module' });
    this.loaded = false;
    return this.worker;
  }

  /** Stops the worker now (also used on timeout); the next run creates a new one. */
  dispose(): void {
    this.worker?.terminate();
    this.worker = null;
    if (this.blobUrl) URL.revokeObjectURL(this.blobUrl);
    this.blobUrl = null;
    this.loaded = false;
  }

  /**
   * Runs `source`, then evaluates `runner` (which must return a JSON string of a list).
   * One run at a time: the caller disables its button while a run is pending.
   */
  run(source: string, runner: string, onPhase: (phase: RunPhase) => void): Promise<RunOutcome> {
    return new Promise((resolve) => {
      const worker = this.ensureWorker();
      const id = this.nextId++;
      let timer: number | undefined;
      const finish = (outcome: RunOutcome) => {
        window.clearTimeout(timer);
        worker.onmessage = null;
        worker.onerror = null;
        resolve(outcome);
      };

      onPhase(this.loaded ? 'running' : 'loading');

      worker.onmessage = (event: MessageEvent<WorkerMessage>) => {
        const msg = event.data;
        if (msg.id !== id) return;
        switch (msg.type) {
          case 'started':
            // The timeout covers the execution only, not the (slow, first-time) Pyodide download.
            this.loaded = true;
            onPhase('running');
            timer = window.setTimeout(() => {
              this.dispose();
              finish({ kind: 'timeout' });
            }, RUN_TIMEOUT_MS);
            break;
          case 'result': {
            let values: RunValue[];
            try {
              const parsed: unknown = JSON.parse(msg.json);
              values = Array.isArray(parsed) ? parsed.map((v) => (typeof v === 'number' ? v : String(v))) : [];
            } catch {
              finish({ kind: 'pythonError', lastLine: 'résultat illisible', recursion: false });
              return;
            }
            finish({ kind: 'values', values });
            break;
          }
          case 'error': {
            const lastLine = lastLineOf(msg.message);
            const recursion =
              msg.isRangeError || lastLine.startsWith('RecursionError') || msg.message.includes('Maximum call stack');
            // After a deep recursion the interpreter state is suspect: start clean next time.
            if (recursion) this.dispose();
            finish({ kind: 'pythonError', lastLine, recursion });
            break;
          }
          case 'loadError':
            this.dispose();
            finish({ kind: 'loadError', message: msg.message });
            break;
        }
      };
      worker.onerror = (event: ErrorEvent) => {
        event.preventDefault();
        this.dispose();
        finish({ kind: 'loadError', message: event.message || 'worker error' });
      };

      worker.postMessage({ id, source, runner });
    });
  }
}
