import type { Finding, ScanOptions } from "@privacyshield/core";

interface ScanRequest {
  id: number;
  text: string;
  options: ScanOptions;
}

interface ScanResponse {
  id: number;
  findings?: Finding[];
  error?: string;
}

interface PendingScan {
  resolve(findings: Finding[]): void;
  reject(error: Error): void;
  timeoutId: number;
}

export interface ScanWorkerClient {
  scan(text: string, options: ScanOptions): Promise<Finding[]>;
  dispose(): void;
}

export function createScanWorkerClient(): ScanWorkerClient {
  const worker = new Worker(new URL("./scan-worker.ts", import.meta.url), {
    type: "module",
  });
  const pending = new Map<number, PendingScan>();
  let nextId = 0;

  worker.addEventListener("message", (event: MessageEvent<ScanResponse>) => {
    const result = pending.get(event.data.id);
    if (!result) return;
    window.clearTimeout(result.timeoutId);
    pending.delete(event.data.id);
    if (event.data.error) {
      result.reject(new Error("Local scan failed"));
    } else {
      result.resolve(event.data.findings ?? []);
    }
  });

  worker.addEventListener("error", () => {
    for (const request of pending.values()) {
      window.clearTimeout(request.timeoutId);
      request.reject(new Error("Local scan worker failed"));
    }
    pending.clear();
  });

  return {
    scan(text, options) {
      const id = ++nextId;
      return new Promise((resolve, reject) => {
        const timeoutId = window.setTimeout(() => {
          pending.delete(id);
          reject(new Error("Local scan timed out"));
        }, 10_000);
        pending.set(id, { resolve, reject, timeoutId });

        const request: ScanRequest = { id, text, options };
        worker.postMessage(request);
      });
    },
    dispose() {
      worker.terminate();
      for (const request of pending.values()) {
        window.clearTimeout(request.timeoutId);
        request.reject(new Error("Local scan worker stopped"));
      }
      pending.clear();
    },
  };
}
