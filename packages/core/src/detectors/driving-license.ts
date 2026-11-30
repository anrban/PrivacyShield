import type { DetectorInput } from "./common.js";
import { findContext, forMatches, makeFinding } from "./common.js";
import type { Finding } from "../types.js";

const LICENSE = /\b[A-Z]{2}\s?\d{2}\s?(?:(?:19|20)?\d{2})\s?\d{7}\b/gi;
const CONTEXT = ["driving license", "driver license", "dl no", "dl number"];

export function detectDrivingLicense(input: DetectorInput) {
  const findings: Finding[] = [];
  forMatches(input.normalized.text, LICENSE, (match) => {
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
        type: "DRIVING_LICENSE",
        start: match.index,
        end: match.index + match[0].length,
        confidence: 0.83,
        validator: "driving-license-pattern-context",
        severity: "high",
      }),
    );
  });
  return findings;
}
