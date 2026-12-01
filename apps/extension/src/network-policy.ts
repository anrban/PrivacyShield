import {
  InMemoryTokenVault,
  applyMasking,
  type EntityType,
  type Finding,
  type MaskStyle,
  type ScanOptions,
} from "@privacyshield/core";

export type NetworkMode = "strict" | "warn" | "audit";
export type NetworkOutcome =
  "clear" | "masked" | "warned" | "audited" | "failed-open" | "unsupported";

export interface NetworkInspectionResult {
  outcome: NetworkOutcome;
  summary: Partial<Record<EntityType, number>>;
  durationMs: number;
  body?: string;
  reason?: "body-too-large" | "timeout" | "scan-error";
}

export const MAX_NETWORK_BODY_CHARS = 64 * 1024;
export const NETWORK_SCAN_TIMEOUT_MS = 2_500;

export async function inspectNetworkBody(
  body: string,
  mode: NetworkMode,
  maskStyle: MaskStyle,
  options: ScanOptions,
  scanText: (text: string, options: ScanOptions) => Promise<Finding[]>,
  timeoutMs = NETWORK_SCAN_TIMEOUT_MS,
): Promise<NetworkInspectionResult> {
  const started = performance.now();
  if (body.length > MAX_NETWORK_BODY_CHARS) {
    return {
      outcome: "failed-open",
      summary: {},
      durationMs: 0,
      reason: "body-too-large",
    };
  }

  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  let findings: Finding[];
  try {
    findings = await Promise.race([
      scanText(body, options),
      new Promise<never>((_resolve, reject) => {
        timeoutId = setTimeout(
          () => reject(new Error("Local network scan timed out")),
          timeoutMs,
        );
      }),
    ]);
  } catch {
    const durationMs = Math.round(performance.now() - started);
    return {
      outcome: "failed-open",
      summary: {},
      durationMs,
      reason: durationMs >= timeoutMs ? "timeout" : "scan-error",
    };
  } finally {
    if (timeoutId !== undefined) clearTimeout(timeoutId);
  }

  const durationMs = Math.round(performance.now() - started);
  if (durationMs >= timeoutMs) {
    return {
      outcome: "failed-open",
      summary: {},
      durationMs,
      reason: "timeout",
    };
  }

  const summary = summarize(findings);
  if (findings.length === 0) {
    return { outcome: "clear", summary, durationMs };
  }
  if (mode === "strict") {
    return {
      outcome: "masked",
      summary,
      durationMs,
      body: applyMasking(body, findings, maskStyle, new InMemoryTokenVault()),
    };
  }
  return {
    outcome: mode === "warn" ? "warned" : "audited",
    summary,
    durationMs,
  };
}

function summarize(
  findings: readonly Finding[],
): Partial<Record<EntityType, number>> {
  const summary: Partial<Record<EntityType, number>> = {};
  for (const finding of findings) {
    summary[finding.type] = (summary[finding.type] ?? 0) + 1;
  }
  return summary;
}
