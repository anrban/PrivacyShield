import type { DetectorInput } from "./common.js";
import { forMatches, makeFinding } from "./common.js";
import type { Finding } from "../types.js";

const HANDLES =
  "okhdfcbank|oksbi|ybl|paytm|upi|ibl|axl|okaxis|okicici|okyesbank|okindus|okkotak|okbob|okpnb|okunionbank|okcanara|okfederal|okidfc|okhdfc";
const UPI = new RegExp(
  `(?<![A-Z0-9._%+-])[A-Z0-9._-]{2,64}@(?:${HANDLES})\\b`,
  "gi",
);

export function detectUpi(input: DetectorInput) {
  const findings: Finding[] = [];
  forMatches(input.normalized.text, UPI, (match) => {
    findings.push(
      makeFinding(input, {
        type: "UPI",
        start: match.index,
        end: match.index + match[0].length,
        confidence: 0.92,
        validator: "known-upi-handle",
        severity: "high",
      }),
    );
  });
  return findings;
}
