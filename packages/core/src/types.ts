export type EntityType =
  | "AADHAAR"
  | "PAN"
  | "CARD"
  | "EMAIL"
  | "PHONE"
  | "UPI"
  | "IFSC"
  | "BANK_ACCOUNT"
  | "PASSPORT"
  | "VOTER_ID"
  | "DRIVING_LICENSE"
  | "GSTIN"
  | "DOB"
  | "NAME"
  | "ADDRESS"
  | "SECRET"
  | "IP";

export type Severity = "low" | "medium" | "high";
export type MaskStyle = "full" | "partial" | "token";
export type ProcessingMode = "fast" | "balanced" | "deep";
export type AuditSource = "text" | "image" | "network";

export interface Finding {
  type: EntityType;
  start: number;
  end: number;
  confidence: number;
  validator: string;
  severity: Severity;
}

export interface ScanOptions {
  threshold?: number;
  enabledEntities?: readonly EntityType[];
  includeIp?: boolean;
  includeNamesAndAddresses?: boolean;
}

export interface RedactOptions extends ScanOptions {
  maskStyle?: MaskStyle;
  tokenVault?: TokenVault;
  mode?: ProcessingMode;
  source?: AuditSource;
  nerAdapter?: NerAdapter;
}

export interface RedactResult {
  sanitized: string;
  findings: Finding[];
  audit: AuditRecord;
}

export interface TokenVault {
  getOrCreate(type: EntityType, value: string): string;
  getValue?(token: string): string | undefined;
}

export interface NerCandidate {
  type: "NAME" | "ADDRESS";
  start: number;
  end: number;
  confidence: number;
}

export interface NerAdapter {
  recognize(text: string): Promise<readonly NerCandidate[]>;
}

export interface AuditItem {
  type: EntityType;
  start: number;
  end: number;
  confidence: number;
  validator: string;
  maskStyle: MaskStyle;
  hash: string;
}

export interface AuditRecord {
  id: string;
  timestamp: string;
  source: AuditSource;
  mode: ProcessingMode;
  summary: Partial<Record<EntityType, number>>;
  items: AuditItem[];
  durationMs: number;
  networkCallsMade: number;
}

export interface AuditMeta {
  originalText: string;
  source?: AuditSource;
  mode?: ProcessingMode;
  maskStyle?: MaskStyle;
  durationMs?: number;
  networkCallsMade?: number;
  timestamp?: string;
  id?: string;
}
