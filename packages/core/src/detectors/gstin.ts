import { gstinCheck } from "../validators/gstin.js";
import type { DetectorInput } from "./common.js";
import { findContext, forMatches, makeFinding } from "./common.js";
import type { Finding } from "../types.js";

const GSTIN = /\b\d{2}[A-Z]{5}\d{4}[A-Z][A-Z0-9]Z[A-Z0-9]\b/gi;
const CONTEXT = ["gstin", "gst no", "gst number", "gst registration"];

export function detectGstin(input: DetectorInput) {
  const findings: Finding[] = [];
  forMatches(input.normalized.text, GSTIN, (match) => {
    const context = findContext(
      input.normalized.text,
      match.index,
      match.index + match[0].length,
      CONTEXT,
    );
    const valid = gstinCheck(match[0]);
    findings.push(
      makeFinding(input, {
        type: "GSTIN",
        start: match.index,
        end: match.index + match[0].length,
        confidence: 0.55 + (valid ? 0.32 : -0.34) + (context ? 0.2 : 0),
        validator: "gstin-checksum",
        severity: "high",
      }),
    );
  });
  return findings;
}
