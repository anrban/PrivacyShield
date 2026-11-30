import type { EntityType, Finding, MaskStyle, TokenVault } from "./types.js";
import { normalizeDigits } from "./detectors/common.js";

export class InMemoryTokenVault implements TokenVault {
  private readonly tokens = new Map<string, string>();
  private readonly values = new Map<string, string>();

  getOrCreate(type: EntityType, value: string): string {
    const key = `${type}:${value}`;
    const existing = this.tokens.get(key);
    if (existing) return existing;

    const token = `[${type}_${this.countType(type) + 1}]`;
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

  private countType(type: EntityType): number {
    let count = 0;
    for (const token of this.values.keys()) {
      if (token.startsWith(`[${type}_`)) count += 1;
    }
    return count;
  }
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
