import type { Finding, ScanOptions } from "@privacyshield/core";

export const SCAN_REQUEST_TYPE = "privacyShield:scan";

export interface ScanRequest {
  type: typeof SCAN_REQUEST_TYPE;
  requestId: number;
  text: string;
  options: ScanOptions;
}

export interface ScanResponse {
  requestId: number;
  findings: Finding[];
}
