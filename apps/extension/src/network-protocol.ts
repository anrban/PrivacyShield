import type { SiteId } from "./settings";
import type { NetworkOutcome } from "./network-policy";
import type { EntityType } from "@privacyshield/core";

export const NETWORK_AUDIT_MESSAGE = "privacyShield:network:audit";
export const NETWORK_AUDIT_KEY = "privacyShieldNetworkAudit";
export const NETWORK_AUDIT_LIMIT = 200;
export const NETWORK_BRIDGE_CHANNEL = "privacyShield:network";

export interface NetworkAuditEntry {
  id: string;
  timestamp: string;
  site: SiteId;
  method: "POST" | "PUT" | "PATCH";
  mode: "strict" | "warn" | "audit";
  outcome: NetworkOutcome;
  summary: Partial<Record<EntityType, number>>;
  durationMs: number;
}

export interface NetworkAuditMessage {
  type: typeof NETWORK_AUDIT_MESSAGE;
  entry: NetworkAuditEntry;
}

export interface NetworkInspectMessage {
  channel: typeof NETWORK_BRIDGE_CHANNEL;
  type: "inspect";
  requestId: string;
  site: SiteId;
  method: "POST" | "PUT" | "PATCH";
  body: string;
}

export interface NetworkResultMessage {
  channel: typeof NETWORK_BRIDGE_CHANNEL;
  type: "result";
  requestId: string;
  outcome: NetworkOutcome;
  body?: string;
  summary: Partial<Record<EntityType, number>>;
  durationMs: number;
}

export interface NetworkSkippedMessage {
  channel: typeof NETWORK_BRIDGE_CHANNEL;
  type: "skipped";
  site: SiteId;
  method: "POST" | "PUT" | "PATCH";
  outcome: "failed-open" | "unsupported";
}

export interface NetworkConfigMessage {
  channel: typeof NETWORK_BRIDGE_CHANNEL;
  type: "config";
  enabled: boolean;
}

export type NetworkBridgeMessage =
  | NetworkInspectMessage
  | NetworkResultMessage
  | NetworkSkippedMessage
  | NetworkConfigMessage;

export function normalizeNetworkAuditEntry(
  value: unknown,
): NetworkAuditEntry | undefined {
  if (!isRecord(value)) return undefined;
  const keys = [
    "id",
    "timestamp",
    "site",
    "method",
    "mode",
    "outcome",
    "summary",
    "durationMs",
  ];
  if (Object.keys(value).some((key) => !keys.includes(key))) return undefined;
  if (
    typeof value.id !== "string" ||
    !/^[a-f\d-]{36}$/i.test(value.id) ||
    typeof value.timestamp !== "string" ||
    !Number.isFinite(Date.parse(value.timestamp)) ||
    !isSiteId(value.site) ||
    (value.method !== "POST" &&
      value.method !== "PUT" &&
      value.method !== "PATCH") ||
    (value.mode !== "strict" &&
      value.mode !== "warn" &&
      value.mode !== "audit") ||
    !isNetworkOutcome(value.outcome) ||
    !isSummary(value.summary) ||
    typeof value.durationMs !== "number" ||
    !Number.isFinite(value.durationMs) ||
    value.durationMs < 0
  ) {
    return undefined;
  }
  return {
    id: value.id,
    timestamp: new Date(value.timestamp).toISOString(),
    site: value.site,
    method: value.method,
    mode: value.mode,
    outcome: value.outcome,
    summary: { ...value.summary },
    durationMs: Math.round(value.durationMs),
  };
}

export function parseNetworkAudit(value: unknown): NetworkAuditEntry[] {
  if (!Array.isArray(value)) return [];
  return value
    .map(normalizeNetworkAuditEntry)
    .filter((entry): entry is NetworkAuditEntry => entry !== undefined)
    .slice(-NETWORK_AUDIT_LIMIT);
}

export function isNetworkAuditEntry(
  value: unknown,
): value is NetworkAuditEntry {
  return normalizeNetworkAuditEntry(value) !== undefined;
}

function isNetworkOutcome(value: unknown): value is NetworkOutcome {
  return (
    value === "clear" ||
    value === "masked" ||
    value === "warned" ||
    value === "audited" ||
    value === "failed-open" ||
    value === "unsupported"
  );
}

function isSummary(
  value: unknown,
): value is Partial<Record<EntityType, number>> {
  if (!isRecord(value)) return false;
  return Object.entries(value).every(
    ([key, count]) =>
      ENTITY_TYPE_SET.has(key as EntityType) &&
      typeof count === "number" &&
      Number.isSafeInteger(count) &&
      count > 0,
  );
}

const ENTITY_TYPE_SET = new Set<EntityType>([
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
]);

function isSiteId(value: unknown): value is SiteId {
  return (
    value === "chatgpt" ||
    value === "claude" ||
    value === "gemini" ||
    value === "perplexity" ||
    value === "localhost"
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
