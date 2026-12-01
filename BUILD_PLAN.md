# PrivacyShield Build Plan

PrivacyShield is a local-first privacy firewall for browser agents. It scans
text and images before they are sent to cloud AI, masks sensitive content, and
keeps an audit trail that never stores raw values.

## Hard constraints

- No user data leaves the device for scanning; no telemetry, analytics, or
  remotely loaded scripts, models, fonts, or language data.
- Raw PII must never be logged, stored, or printed. Audit data is metadata-only.
- The shared `packages/core` engine is pure TypeScript with no browser or
  extension globals.
- Heavy image and model work runs off the UI thread and is loaded only as needed.
- Support low-end devices with fast/balanced/deep processing tiers.

## Repository layout

```text
.github/copilot-instructions.md
BUILD_PLAN.md
PROGRESS.md
packages/core/       Shared TypeScript engine and tests
apps/extension/      Chrome Manifest V3 extension
apps/pwa/            Installable phone-friendly web app
demo/                Fake KYC page and demo assets
eval/                Synthetic evaluation and benchmarks
docs/                Architecture, threat model, and demo guide
```

## Phases

0. **Scaffold and tooling:** npm workspaces, strict shared TypeScript config,
   core test harness, buildable extension and PWA shells, lint/format configs.
1. **Core text engine:** checksum validators, PII/secret detectors, overlap
   resolution, configurable masking, and focused tests.
2. **Audit and tiers:** metadata-only audit exports, device tier selection,
   tests, and a local CLI.
3. **Extension text MVP:** prompt interception, review UI, paste handling,
   popup, options, and page-text sanitization.
4. **Image redaction:** local face detection and OCR, sensitive-region masking,
   worker processing, and extension integration.
5. **Network firewall and proof UI:** guarded request inspection, safe
   communication, metadata-only event aggregation, and dashboard.
6. **Phone PWA:** text/image workflows, offline support, and share target.
7. **Optional NER and reversible tokens:** local heuristic/model detection and
   in-memory token vault.
8. **Evaluation and tuning:** synthetic dataset, accuracy report, benchmarks,
   and pathological-input checks.
9. **Demo and final polish:** fake KYC demo, documentation, URL audit, and
   release checklist.
10. **Opt-in browser AI coverage:** optional HTTP/HTTPS host permissions,
    generic prompt-field detection, onboarding, and permission/selector tests.

## Phase 0: Scaffold and tooling

Create npm workspaces for `packages/core`, `apps/extension`, and `apps/pwa`.
Use strict TypeScript with ES2022 and bundler module resolution. The core
exports a placeholder version and has a passing Vitest sample test. The
extension uses Vite and `@crxjs/vite-plugin` with a minimal MV3 manifest,
background/content entries, and a popup displaying the core version. The PWA
uses Vite, imports the core, and includes a manifest and service-worker
placeholder. Configure ESLint and Prettier and document local build/dev
commands in the root README.

**Acceptance:** `npm install`, `npm run build`, and `npm test` pass; the
extension output can be loaded unpacked; the popup and PWA display the core
version.

## Phase 1: Core text engine

Implement `scan(text, options)` and `redact(text, options)` with findings that
retain original-text offsets. Cover Aadhaar (Verhoeff), PAN, payment cards
(Luhn), email, phone, UPI, IFSC, contextual account/passport/voter/DL/GSTIN/DOB,
secrets, and IP addresses. Normalize formatted/Unicode digits, score context
and validators, resolve overlapping detections, and support full, partial, and
per-run token masking. Add valid, invalid, near-miss, formatting, overlap, and
performance tests.

**Acceptance:** checksum-backed positive/negative cases, secrets/JWTs, and the
1 MB regex-tier performance test pass.

## Phase 2: Audit, tiers, and harness

Build metadata-only audit records with in-memory salted hashes, JSON/CSV
exports, injectable device-tier detection, and a local redaction CLI.

Audit records contain an id, ISO timestamp, source (`text`, `image`, or
`network`), mode (`fast`, `balanced`, or `deep`), per-entity counts, finding
offsets/confidence/validator/mask-style, six-hex-character salted hashes,
duration, and network-call count. The salt is random per audit session and is
never persisted. Raw values may be transiently read to hash them but must not
be present in any record or export.

`detectTier(environment)` accepts CPU concurrency, device memory, WebGPU
availability, and reduced-data preference. It combines those injectable
capabilities with a short local micro-benchmark; device environments that
already require fast mode should skip the benchmark. Fast mode always remains
available, balanced mode enables face detection, and deep mode enables OCR/NER
when those later-phase features are installed.

`redact()` returns `{ sanitized, findings, audit }`; it is asynchronous to
complete Web Crypto hashes. The `eval/` Node CLI accepts a text-file path and
prints only the sanitized text and an audit summary.

**Acceptance:** serialized JSON/CSV contain no matched raw value, tier
selection works with mocked low/mid/high environments, and the CLI works on a
local text file.

## Phase 3: Chrome extension MVP

Intercept text submission and paste on supported AI sites, show a Shadow DOM
review UI, provide popup/options controls, and run expensive work in workers.

## Phase 4: Image redaction

Add local face detection, OCR, sensitive-region masking, cancellation/progress,
and extension image/screenshot flows. Keep face detection out of fast mode and
OCR opt-in to deep mode.

## Phase 5: Network firewall and proof UI

Inspect supported AI-domain request bodies with strict/warn/audit behavior,
fail open on timeouts/errors, and maintain a bounded metadata-only audit feed
and dashboard.

## Phase 6: Phone PWA

Provide mobile text and image flows, offline assets, tier controls, audit
export, and Android share-target support.

## Phase 7: Optional NER and reversible tokens

Add lightweight local name/address heuristics and an optional deep-mode NER
adapter. Keep reversible values only in an in-memory vault by default.

## Phase 8: Evaluation and performance

Generate synthetic labeled data, measure precision/recall/F1 and scan
performance, and add pathological-input tests and device benchmark guidance.

## Phase 9: Demo and polish

Create fake-only demo data, a local mock server, demo/threat/architecture docs,
and a final built-URL audit and release checklist.

## Phase 10: Opt-in browser AI coverage

Keep the existing configured AI sites enabled by their current per-site
settings. Add an explicit opt-in that requests optional HTTP/HTTPS site access,
then inspect only fields whose accessible labels or nearby form metadata look
like AI prompts. Keep generic network-request interception disabled and explain
that native apps and websites with unrecognized page structures are unsupported.

**Acceptance:** broad host access is absent from required permissions, the
popup discloses the request before enabling it, generic prompt heuristics avoid
ordinary unlabeled/search/email fields, and extension tests/build pass.

## Priority and fallback

Build in phase order. If time is limited, prioritize phases 0–3, the demo kit,
then image redaction and network proof. If CRXJS blocks the extension build,
use plain Vite multi-entry output and copy a handwritten manifest into `dist`.
All IDs and credentials in fixtures and demos must be synthetic.
