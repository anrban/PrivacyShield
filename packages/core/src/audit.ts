import type { AuditMeta, AuditRecord, EntityType, Finding } from "./types.js";

export interface AuditCryptoProvider {
  randomHex(byteLength: number): string;
  sha256Hex(value: string): Promise<string>;
}

export class WebCryptoAuditProvider implements AuditCryptoProvider {
  constructor(private readonly cryptoApi: Crypto = globalThis.crypto) {}

  randomHex(byteLength: number): string {
    const bytes = this.cryptoApi.getRandomValues(new Uint8Array(byteLength));
    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join(
      "",
    );
  }

  async sha256Hex(value: string): Promise<string> {
    const bytes = new TextEncoder().encode(value);
    const digest = await this.cryptoApi.subtle.digest("SHA-256", bytes);
    return Array.from(new Uint8Array(digest), (byte) =>
      byte.toString(16).padStart(2, "0"),
    ).join("");
  }
}

export class AuditSession {
  private salt: string | undefined;

  constructor(private readonly cryptoProvider: AuditCryptoProvider) {}

  async hashValue(value: string): Promise<string> {
    this.salt ??= this.cryptoProvider.randomHex(16);
    return (await this.cryptoProvider.sha256Hex(`${this.salt}${value}`)).slice(
      0,
      6,
    );
  }

  createId(): string {
    const hex = this.cryptoProvider.randomHex(16).split("");
    hex[12] = "4";
    hex[16] = ((Number.parseInt(hex[16], 16) & 0x3) | 0x8).toString(16);
    const value = hex.join("");
    return `${value.slice(0, 8)}-${value.slice(8, 12)}-${value.slice(12, 16)}-${value.slice(16, 20)}-${value.slice(20)}`;
  }
}

const defaultSession = new AuditSession(new WebCryptoAuditProvider());

export async function buildAuditRecord(
  findings: readonly Finding[],
  meta: AuditMeta,
  session: AuditSession = defaultSession,
): Promise<AuditRecord> {
  const maskStyle = meta.maskStyle ?? "full";
  const items = await Promise.all(
    findings.map(async (finding) => {
      const value = meta.originalText.slice(finding.start, finding.end);
      return {
        type: finding.type,
        start: finding.start,
        end: finding.end,
        confidence: finding.confidence,
        validator: finding.validator,
        maskStyle,
        hash: await session.hashValue(value),
      };
    }),
  );
  const summary: Partial<Record<EntityType, number>> = {};
  for (const item of items) {
    summary[item.type] = (summary[item.type] ?? 0) + 1;
  }

  return {
    id: meta.id ?? session.createId(),
    timestamp: meta.timestamp ?? new Date().toISOString(),
    source: meta.source ?? "text",
    mode: meta.mode ?? "fast",
    summary,
    items,
    durationMs: Math.max(0, meta.durationMs ?? 0),
    networkCallsMade: Math.max(0, meta.networkCallsMade ?? 0),
  };
}

export function toJson(record: AuditRecord): string {
  return JSON.stringify(record, null, 2);
}

export function toCsv(record: AuditRecord): string {
  const headers = [
    "id",
    "timestamp",
    "source",
    "mode",
    "type",
    "start",
    "end",
    "confidence",
    "validator",
    "maskStyle",
    "hash",
    "durationMs",
    "networkCallsMade",
  ];
  const rows = record.items.map((item) =>
    [
      record.id,
      record.timestamp,
      record.source,
      record.mode,
      item.type,
      item.start,
      item.end,
      item.confidence,
      item.validator,
      item.maskStyle,
      item.hash,
      record.durationMs,
      record.networkCallsMade,
    ]
      .map(csvCell)
      .join(","),
  );

  if (rows.length === 0) {
    rows.push(
      [
        record.id,
        record.timestamp,
        record.source,
        record.mode,
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        record.durationMs,
        record.networkCallsMade,
      ]
        .map(csvCell)
        .join(","),
    );
  }

  return [headers.join(","), ...rows].join("\n");
}

function csvCell(value: string | number): string {
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}
