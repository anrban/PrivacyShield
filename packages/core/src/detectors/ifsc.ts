import type { DetectorInput } from "./common.js";
import { forMatches, makeFinding } from "./common.js";
import type { Finding } from "../types.js";

const IFSC = /\b[A-Z]{4}0[A-Z0-9]{6}\b/gi;

export function detectIfsc(input: DetectorInput) {
  const findings: Finding[] = [];
  forMatches(input.normalized.text, IFSC, (match) => {
    findings.push(
      makeFinding(input, {
        type: "IFSC",
        start: match.index,
        end: match.index + match[0].length,
        confidence: 0.91,
        validator: "ifsc-pattern",
        severity: "medium",
      }),
    );
  });
  return findings;
}
