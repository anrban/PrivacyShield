import { isHighEntropy } from "../validators/entropy.js";
import type { DetectorInput } from "./common.js";
import { forMatches, makeFinding } from "./common.js";
import type { Finding } from "../types.js";

const CREDENTIAL_PATTERNS = [
  /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g,
  /\b(?:gh[pousr]_[A-Za-z0-9]{20,100}|github_pat_[A-Za-z0-9_]{20,100})\b/g,
  /\bAIza[A-Za-z0-9_-]{35}\b/g,
  /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g,
  /\beyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g,
  /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]{1,8192}?-----END [A-Z0-9 ]*PRIVATE KEY-----/g,
  /\b(?:password|pwd|secret)\s*[:=]\s*(?:"[^"\r\n]{1,256}"|'[^'\r\n]{1,256}'|[^\s,;]{1,256})/gi,
];
const ENTROPY_TOKEN = /\b[A-Za-z0-9_+/=-]{24,128}\b/g;

export function detectSecrets(input: DetectorInput) {
  const findings: Finding[] = [];
  const text = input.normalized.text;

  for (const pattern of CREDENTIAL_PATTERNS) {
    forMatches(text, pattern, (match) => {
      findings.push(
        makeFinding(input, {
          type: "SECRET",
          start: match.index,
          end: match.index + match[0].length,
          confidence: 0.98,
          validator: "credential-pattern",
          severity: "high",
        }),
      );
    });
  }

  forMatches(text, ENTROPY_TOKEN, (match) => {
    if (!isHighEntropy(match[0])) return;
    findings.push(
      makeFinding(input, {
        type: "SECRET",
        start: match.index,
        end: match.index + match[0].length,
        confidence: 0.82,
        validator: "shannon-entropy",
        severity: "medium",
      }),
    );
  });

  return findings;
}
