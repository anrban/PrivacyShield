import type { DetectorInput } from "./common.js";
import { findContext, forMatches, makeFinding } from "./common.js";
import type { Finding } from "../types.js";

const VOTER_ID = /\b[A-Z]{3}[0-9]{7}\b/gi;
const CONTEXT = ["voter", "epic", "election card"];

export function detectVoterId(input: DetectorInput) {
  const findings: Finding[] = [];
  forMatches(input.normalized.text, VOTER_ID, (match) => {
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
        type: "VOTER_ID",
        start: match.index,
        end: match.index + match[0].length,
        confidence: 0.84,
        validator: "voter-id-pattern-context",
        severity: "high",
      }),
    );
  });
  return findings;
}
