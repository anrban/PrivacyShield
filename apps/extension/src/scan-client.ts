import type { Finding, ScanOptions } from "@privacyshield/core";

import {
  SCAN_REQUEST_TYPE,
  type ScanRequest,
  type ScanResponse,
} from "./scan-protocol";

export interface ScanClient {
  scan(
    text: string,
    options: ScanOptions,
    timeoutMs?: number,
  ): Promise<Finding[]>;
}

export function createScanClient(): ScanClient {
  let nextRequestId = 0;

  return {
    scan(text, options, timeoutMs = 10_000) {
      const request: ScanRequest = {
        type: SCAN_REQUEST_TYPE,
        requestId: ++nextRequestId,
        text,
        options,
      };

      return new Promise((resolve, reject) => {
        let settled = false;
        const timeoutId = window.setTimeout(() => {
          settled = true;
          reject(new Error("Local scan timed out"));
        }, timeoutMs);

        const fail = (error: Error): void => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timeoutId);
          reject(error);
        };

        void chrome.runtime.sendMessage(request).then(
          (response: unknown) => {
            if (settled) return;
            settled = true;
            window.clearTimeout(timeoutId);
            if (!isScanResponse(response, request.requestId)) {
              reject(new Error("Local scan failed"));
            } else {
              resolve(response.findings);
            }
          },
          () => fail(new Error("Local scan worker failed")),
        );
      });
    },
  };
}

function isScanResponse(
  value: unknown,
  requestId: number,
): value is ScanResponse {
  if (!isRecord(value)) return false;
  const response = value;
  return response.requestId === requestId && Array.isArray(response.findings);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
