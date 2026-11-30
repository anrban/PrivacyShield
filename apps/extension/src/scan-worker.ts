/// <reference lib="webworker" />

import { scan } from "@privacyshield/core";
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

const scope = self as DedicatedWorkerGlobalScope;

scope.addEventListener("message", (event: MessageEvent<ScanRequest>) => {
  const request = event.data;
  try {
    const findings = scan(request.text, request.options);
    const response: ScanResponse = { id: request.id, findings };
    scope.postMessage(response);
  } catch (error) {
    const response: ScanResponse = {
      id: request.id,
      error: error instanceof Error ? error.message : "Local scan failed",
    };
    scope.postMessage(response);
  }
});

export {};
