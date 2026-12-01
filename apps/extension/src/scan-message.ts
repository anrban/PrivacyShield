import { scan, type EntityType, type ScanOptions } from "@privacyshield/core";

import { SCAN_REQUEST_TYPE, type ScanResponse } from "./scan-protocol";

const ENTITY_TYPES: readonly EntityType[] = [
  "AADHAAR",
  "PAN",
  "CARD",
  "EMAIL",
  "PHONE",
  "UPI",
  "IFSC",
  "BANK_ACCOUNT",
  "PASSPORT",
  "VOTER_ID",
  "DRIVING_LICENSE",
  "GSTIN",
  "DOB",
  "NAME",
  "ADDRESS",
  "SECRET",
  "IP",
];

export function handleScanMessage(message: unknown): ScanResponse | undefined {
  if (!isRecord(message) || message.type !== SCAN_REQUEST_TYPE) return;
  if (
    typeof message.requestId !== "number" ||
    !Number.isSafeInteger(message.requestId) ||
    typeof message.text !== "string"
  ) {
    return;
  }

  const options = parseScanOptions(message.options);
  if (!options) return;

  return {
    requestId: message.requestId,
    findings: scan(message.text, options),
  };
}

function parseScanOptions(value: unknown): ScanOptions | undefined {
  if (!isRecord(value)) return;
  const options: ScanOptions = {};

  if (value.threshold !== undefined) {
    if (
      typeof value.threshold !== "number" ||
      !Number.isFinite(value.threshold) ||
      value.threshold < 0 ||
      value.threshold > 1
    ) {
      return;
    }
    options.threshold = value.threshold;
  }

  if (value.includeIp !== undefined) {
    if (typeof value.includeIp !== "boolean") return;
    options.includeIp = value.includeIp;
  }

  if (value.enabledEntities !== undefined) {
    if (
      !Array.isArray(value.enabledEntities) ||
      !value.enabledEntities.every(isEntityType)
    ) {
      return;
    }
    options.enabledEntities = value.enabledEntities;
  }

  return options;
}

function isEntityType(value: unknown): value is EntityType {
  return (
    typeof value === "string" && ENTITY_TYPES.some((type) => type === value)
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
