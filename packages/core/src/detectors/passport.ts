import type { DetectorInput } from "./common.js";
import { findContext, forMatches, makeFinding } from "./common.js";
import type { Finding } from "../types.js";

const PASSPORT = /\b[A-PR-WY][1-9]\d{6}[1-9]\b/gi;
const CONTEXT = ["passport", "travel document"];

export function detectPassport(input: DetectorInput) {
  const findings: Finding[] = [];
  forMatches(input.normalized.text, PASSPORT, (match) => {
    if (
      !findContext(
        input.normalized.text,
        match.index,
        match.index + match[0].length,
        CONTEXT,
      )
    ) {
      return;
    }
    findings.push(
      makeFinding(input, {
        type: "PASSPORT",
        start: match.index,
        end: match.index + match[0].length,
        confidence: 0.84,
        validator: "passport-pattern-context",
        severity: "high",
      }),
    );
  });
  return findings;
}
