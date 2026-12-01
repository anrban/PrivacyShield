import type {
  EntityType,
  MaskStyle,
  ProcessingMode,
} from "@privacyshield/core";

import type { NetworkMode } from "./network-policy";

export const ENTITY_TYPES: readonly EntityType[] = [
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

export const SITE_IDS = [
  "chatgpt",
  "claude",
  "gemini",
  "perplexity",
  "localhost",
] as const;
export type SiteId = (typeof SITE_IDS)[number];
export type ProtectionMode = "auto" | ProcessingMode;

export interface PrivacyShieldSettings {
  sites: Record<SiteId, boolean>;
  protectAllSites: boolean;
  mode: ProtectionMode;
  networkMode: NetworkMode;
  maskStyle: MaskStyle;
  entities: Record<EntityType, boolean>;
  threshold: number;
}

export const SETTINGS_KEY = "privacyShieldSettings";
export const MASKED_COUNT_KEY = "privacyShieldMaskedCount";

export async function loadSettings(): Promise<PrivacyShieldSettings> {
  const stored = await chrome.storage.local.get(SETTINGS_KEY);
  return parseSettings(stored[SETTINGS_KEY]);
}

export async function saveSettings(
  settings: PrivacyShieldSettings,
): Promise<void> {
  await chrome.storage.local.set({ [SETTINGS_KEY]: settings });
}

export function defaultSettings(): PrivacyShieldSettings {
  return {
    sites: {
      chatgpt: true,
      claude: true,
      gemini: true,
      perplexity: true,
      localhost: true,
    },
    protectAllSites: false,
    mode: "auto",
    networkMode: "strict",
    maskStyle: "partial",
    entities: {
      ...(Object.fromEntries(
        ENTITY_TYPES.map((type) => [type, true]),
      ) as Record<EntityType, boolean>),
      IP: false,
      NAME: false,
      ADDRESS: false,
    },
    threshold: 0.68,
  };
}

export function parseSettings(value: unknown): PrivacyShieldSettings {
  const defaults = defaultSettings();
  if (!isRecord(value)) return defaults;

  const rawSites = isRecord(value.sites) ? value.sites : {};
  const sites = { ...defaults.sites };
  for (const id of SITE_IDS) {
    if (typeof rawSites[id] === "boolean") sites[id] = rawSites[id];
  }

  const rawEntities = isRecord(value.entities) ? value.entities : {};
  const entities = { ...defaults.entities };
  for (const type of ENTITY_TYPES) {
    if (typeof rawEntities[type] === "boolean") {
      entities[type] = rawEntities[type];
    }
  }

  const mode =
    value.mode === "fast" ||
    value.mode === "balanced" ||
    value.mode === "deep" ||
    value.mode === "auto"
      ? value.mode
      : defaults.mode;
  const networkMode =
    value.networkMode === "strict" ||
    value.networkMode === "warn" ||
    value.networkMode === "audit"
      ? value.networkMode
      : defaults.networkMode;
  const maskStyle =
    value.maskStyle === "full" ||
    value.maskStyle === "partial" ||
    value.maskStyle === "token"
      ? value.maskStyle
      : defaults.maskStyle;
  const threshold =
    typeof value.threshold === "number" &&
    Number.isFinite(value.threshold) &&
    value.threshold >= 0 &&
    value.threshold <= 1
      ? value.threshold
      : defaults.threshold;

  return {
    sites,
    protectAllSites:
      typeof value.protectAllSites === "boolean"
        ? value.protectAllSites
        : defaults.protectAllSites,
    mode,
    networkMode,
    maskStyle,
    entities,
    threshold,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
