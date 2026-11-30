import type { DetectorInput } from "./common.js";
import { forMatches, makeFinding } from "./common.js";
import type { Finding } from "../types.js";

const EMAIL =
  /(?<![A-Z0-9._%+-])[A-Z0-9_%+-]+(?:\.[A-Z0-9_%+-]+)*@[A-Z0-9](?:[A-Z0-9-]{0,61}[A-Z0-9])?(?:\.[A-Z0-9](?:[A-Z0-9-]{0,61}[A-Z0-9])?)+/gi;

export function detectEmail(input: DetectorInput) {
  const findings: Finding[] = [];
  forMatches(input.normalized.text, EMAIL, (match) => {
    findings.push(
      makeFinding(input, {
        type: "EMAIL",
        start: match.index,
        end: match.index + match[0].length,
        confidence: 0.94,
        validator: "email-pattern",
        severity: "high",
      }),
    );
  });
  return findings;
}
