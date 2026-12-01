import { detectAadhaar } from "./detectors/aadhaar.js";
import { detectBankAccount } from "./detectors/bank-account.js";
import { detectCard } from "./detectors/card.js";
import { detectDob } from "./detectors/dob.js";
import { detectDrivingLicense } from "./detectors/driving-license.js";
import { detectEmail } from "./detectors/email.js";
import { detectGstin } from "./detectors/gstin.js";
import { detectIfsc } from "./detectors/ifsc.js";
import { detectIp } from "./detectors/ip.js";
import { detectNamesAndAddresses } from "./detectors/ner-heuristics.js";
import {
  findDigitSequences,
  normalizeText,
  type DetectorInput,
} from "./detectors/common.js";
import { detectPan } from "./detectors/pan.js";
import { detectPassport } from "./detectors/passport.js";
import { detectPhone } from "./detectors/phone.js";
import { detectSecrets } from "./detectors/secrets.js";
import { detectUpi } from "./detectors/upi.js";
import { detectVoterId } from "./detectors/voter-id.js";
import { buildAuditRecord } from "./audit.js";
import { InMemoryTokenVault, applyMasking } from "./masking.js";
import type {
  EntityType,
  Finding,
  RedactOptions,
  RedactResult,
  ScanOptions,
} from "./types.js";

const PRIORITY: Record<EntityType, number> = {
  CARD: 100,
  AADHAAR: 95,
  SECRET: 90,
  PAN: 85,
  GSTIN: 82,
  PASSPORT: 80,
  VOTER_ID: 80,
  DRIVING_LICENSE: 80,
  BANK_ACCOUNT: 78,
  DOB: 75,
  NAME: 65,
  ADDRESS: 78,
  UPI: 70,
  EMAIL: 70,
  IFSC: 65,
  PHONE: 50,
  IP: 10,
};

const DETECTORS = [
  detectAadhaar,
  detectPan,
  detectCard,
  detectEmail,
  detectPhone,
  detectUpi,
  detectIfsc,
  detectBankAccount,
  detectPassport,
  detectVoterId,
  detectDrivingLicense,
  detectGstin,
  detectDob,
  detectSecrets,
] as const;

export function scan(text: string, options: ScanOptions = {}): Finding[] {
  const threshold = options.threshold ?? 0.68;
  if (threshold < 0 || threshold > 1 || !Number.isFinite(threshold)) {
    throw new RangeError("threshold must be a finite number between 0 and 1");
  }

  const normalized = normalizeText(text);
  const input: DetectorInput = {
    normalized,
    digitSequences: findDigitSequences(normalized.text),
  };
  const enabled = new Set(options.enabledEntities);
  const filterByEntity = options.enabledEntities !== undefined;
  const candidates: Finding[] = [];

  for (const detector of DETECTORS) {
    candidates.push(...detector(input));
  }
  if (options.includeIp === true) candidates.push(...detectIp(input));
  if (
    options.includeNamesAndAddresses === true ||
    (filterByEntity && (enabled.has("NAME") || enabled.has("ADDRESS")))
  ) {
    candidates.push(...detectNamesAndAddresses(input));
  }

  const filtered = candidates.filter(
    (finding) =>
      finding.confidence >= threshold &&
      (!filterByEntity || enabled.has(finding.type)),
  );

  return resolveOverlaps(filtered);
}

export async function redact(
  text: string,
  options: RedactOptions = {},
): Promise<RedactResult> {
  const started = Date.now();
  let findings = scan(text, options);
  if (options.mode === "deep" && options.nerAdapter) {
    const candidates = await options.nerAdapter.recognize(text);
    const enabled = options.enabledEntities
      ? new Set(options.enabledEntities)
      : undefined;
    const adapterFindings = candidates.map((candidate) => {
      if (
        (candidate.type !== "NAME" && candidate.type !== "ADDRESS") ||
        !Number.isSafeInteger(candidate.start) ||
        !Number.isSafeInteger(candidate.end) ||
        candidate.start < 0 ||
        candidate.end > text.length ||
        candidate.start >= candidate.end ||
        !Number.isFinite(candidate.confidence) ||
        candidate.confidence < 0 ||
        candidate.confidence > 1
      ) {
        throw new RangeError("NER adapter returned an invalid finding");
      }
      return candidate;
    });
    const acceptedFindings = adapterFindings
      .filter(
        (candidate) => enabled === undefined || enabled.has(candidate.type),
      )
      .map((candidate) => ({
        ...candidate,
        validator: "local-ner-adapter",
        severity:
          candidate.type === "ADDRESS"
            ? ("high" as const)
            : ("medium" as const),
      }))
      .filter(
        (candidate) => candidate.confidence >= (options.threshold ?? 0.68),
      );
    findings = resolveOverlaps([...findings, ...acceptedFindings]);
  }
  const maskStyle = options.maskStyle ?? "full";
  const sanitized = applyMasking(
    text,
    findings,
    maskStyle,
    options.tokenVault ?? new InMemoryTokenVault(),
  );
  const audit = await buildAuditRecord(findings, {
    originalText: text,
    source: options.source ?? "text",
    mode: options.mode ?? "fast",
    maskStyle,
  });
  audit.durationMs = Date.now() - started;
  return { sanitized, findings, audit };
}

function resolveOverlaps(findings: Finding[]): Finding[] {
  const ordered = [...findings].sort(
    (left, right) => left.start - right.start || right.end - left.end,
  );
  const resolved: Finding[] = [];
  let group: Finding[] = [];
  let groupEnd = -1;

  const resolveGroup = () => {
    if (group.length === 0) return;
    const ranked = group.sort((left, right) => {
      const score =
        PRIORITY[right.type] -
        PRIORITY[left.type] +
        (right.confidence - left.confidence) * 10;
      return score || left.start - right.start || right.end - left.end;
    });
    const accepted: Finding[] = [];

    for (const candidate of ranked) {
      if (
        accepted.some(
          (existing) =>
            candidate.start < existing.end && existing.start < candidate.end,
        )
      ) {
        continue;
      }
      accepted.push(candidate);
    }

    accepted.sort((left, right) => left.start - right.start);
    resolved.push(...accepted);
    group = [];
    groupEnd = -1;
  };

  for (const finding of ordered) {
    if (group.length > 0 && finding.start >= groupEnd) resolveGroup();
    group.push(finding);
    groupEnd = Math.max(groupEnd, finding.end);
  }
  resolveGroup();

  return resolved;
}
