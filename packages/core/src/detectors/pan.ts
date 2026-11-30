import type { DetectorInput } from "./common.js";
import { forMatches, makeFinding } from "./common.js";
import type { Finding } from "../types.js";

const PAN = /\b[A-Z]{5}[0-9]{4}[A-Z]\b/gi;
const HOLDER_TYPES = new Set([
  "P",
  "C",
  "H",
  "F",
  "A",
  "T",
  "B",
  "L",
  "J",
  "G",
]);

export function detectPan(input: DetectorInput) {
  const findings: Finding[] = [];
  forMatches(input.normalized.text, PAN, (match) => {
    const value = match[0].toUpperCase();
    if (!HOLDER_TYPES.has(value[3])) return;
    findings.push(
      makeFinding(input, {
        type: "PAN",
        start: match.index,
        end: match.index + match[0].length,
        confidence: 0.94,
        validator: "pan-pattern",
        severity: "high",
      }),
    );
  });
  return findings;
}
