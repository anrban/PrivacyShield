import type { EntityType, Finding, MaskStyle, TokenVault } from "./types.js";
import { normalizeDigits } from "./detectors/common.js";

export class InMemoryTokenVault implements TokenVault {
  private readonly tokens = new Map<string, string>();
  private readonly values = new Map<string, string>();
  private readonly counters = new Map<EntityType, number>();

  constructor(private readonly sessionId = "") {
    if (sessionId && !/^[A-Za-z0-9-]{1,36}$/.test(sessionId)) {
      throw new RangeError("Token vault session ID must be alphanumeric");
    }
  }

  getOrCreate(type: EntityType, value: string): string {
    const key = `${type}:${value}`;
    const existing = this.tokens.get(key);
    if (existing) return existing;

    const session = this.sessionId ? `_${this.sessionId}` : "";
    const nextIndex = (this.counters.get(type) ?? 0) + 1;
    const token = `[${type}${session}_${nextIndex}]`;
    this.counters.set(type, nextIndex);
    this.tokens.set(key, token);
    this.values.set(token, value);
    return token;
  }

  getValue(token: string): string | undefined {
    return this.values.get(token);
  }

  clear(): void {
    this.tokens.clear();
    this.values.clear();
  }
}

export function restoreTokens(text: string, vault: TokenVault): string {
  if (!vault.getValue) return text;
  return text.replace(
    /\[[A-Z_]+(?:_[A-Za-z0-9-]+)?_\d+\]/g,
    (token) => vault.getValue?.(token) ?? token,
  );
}

export function maskValue(
  value: string,
  finding: Finding,
  style: MaskStyle,
  vault: TokenVault,
): string {
  if (style === "full") return `[${finding.type}]`;
  if (style === "token") return vault.getOrCreate(finding.type, value);

  const digits = normalizeDigits(value).replace(/\D/g, "");
  if (finding.type === "PAN" && value.length === 10) {
    return "XXXXX****X";
  }
  if (finding.type === "AADHAAR" && digits.length === 12) {
    return `XXXX XXXX ${digits.slice(-4)}`;
  }
  if (finding.type === "CARD" && digits.length >= 12) {
    return `XXXX XXXX XXXX ${digits.slice(-4)}`;
  }
  if (finding.type === "SECRET") return "[SECRET]";
  if (finding.type === "EMAIL") {
    const at = value.lastIndexOf("@");
    return at > 0 ? `${value[0]}***${value.slice(at)}` : "[EMAIL]";
  }
  if (["PHONE", "BANK_ACCOUNT"].includes(finding.type) && digits.length >= 4) {
    return `${"X".repeat(Math.max(4, digits.length - 4))}${digits.slice(-4)}`;
  }

  return `[${finding.type}]`;
}

export function applyMasking(
  text: string,
  findings: readonly Finding[],
  style: MaskStyle,
  vault: TokenVault,
): string {
  let cursor = 0;
  let sanitized = "";

  for (const finding of findings) {
    sanitized += text.slice(cursor, finding.start);
    sanitized += maskValue(
      text.slice(finding.start, finding.end),
      finding,
      style,
      vault,
    );
    cursor = finding.end;
  }

  return sanitized + text.slice(cursor);
}
