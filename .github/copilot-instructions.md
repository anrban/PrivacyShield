# Project rules for PrivacyShield

PrivacyShield is an on-device PII and credential redactor for a Chrome MV3
extension and a phone-friendly PWA.

## Non-negotiable rules

- Never make network requests containing user data. Do not add telemetry,
  analytics, CDN-loaded scripts, or remote models/fonts. Bundle assets locally.
- Never log, store, or print raw PII. Audit records may contain only types,
  counts, offsets, confidence, and salted truncated hashes.
- `packages/core` must remain pure TypeScript: no `document`, `window`, or
  `chrome.*` imports. Pass platform dependencies through interfaces.
- Heavy OCR, face detection, and NER work belongs in workers or offscreen
  documents, not on the UI thread.
- Lazy-load models and heavy libraries only when the selected tier needs them.
- Use TypeScript strict mode and unit-test detector/validator behavior,
  including valid, invalid, and near-miss cases.
- Prefer small, clear pure functions. Explain non-obvious checksum logic.

## Workflow

- Work on one phase at a time, following `BUILD_PLAN.md`.
- Before coding, read `PROGRESS.md` and the current phase in `BUILD_PLAN.md`.
- After a phase, run relevant tests/builds, fix failures, and update
  `PROGRESS.md` with completed work, decisions, known issues, and the next step.
- Resolve ordinary ambiguity with the simplest reasonable choice and record it.
