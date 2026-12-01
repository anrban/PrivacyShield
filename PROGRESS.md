# PROGRESS

## Phase checklist

- [x] Phase 0: Scaffold and tooling
- [x] Phase 1: Core text engine (validators + detectors + masking)
- [x] Phase 2: Audit log + tiers + test harness
- [x] Phase 3: Chrome extension MVP (localhost Chrome smoke test passed)
- [x] Phase 4: Image redaction (faces + OCR + regions)
- [x] Phase 5: Network firewall layer + proof UI
- [x] Phase 6: PWA for phones
- [x] Phase 7: Optional NER + reversible tokens
- [x] Phase 8: Evaluation, benchmarks, performance tuning
- [x] Phase 9: Demo kit, docs, and final polish
- [x] Phase 10: Opt-in browser AI coverage

## Decisions made

- Use npm workspaces and keep `packages/core` independent of browser APIs.
- Use the CRXJS Vite plugin for the initial MV3 scaffold; the build-plan
  fallback remains plain Vite with a copied manifest if CRXJS proves unreliable.
- Keep the initial PWA and extension shells intentionally minimal; feature work
  belongs to its corresponding phase.
- Default scan confidence threshold is `0.68`; IP detection is opt-in because
  addresses are lower-severity and can be ordinary network metadata.
- Use explicit `.js` relative imports in core source so its emitted ESM works
  both in browser bundlers and directly in Node.
- Checksum failures on Aadhaar/cards remain below threshold unless matching
  context is nearby (including the common Aadhaar spelling variant `adhar`);
  GSTIN validation uses the base-36 weighted checksum.
- Token values are retained only by an explicitly supplied in-memory vault;
  each `redact` call otherwise creates a fresh vault.
- `redact` is asynchronous from Phase 2 onward because it creates salted
  Web-Crypto audit hashes; the audit session salt is held only in memory.
- Tier detection takes injected capability data and skips the 50 ms benchmark
  when reduced-data preference or low CPU/memory already selects fast mode.
- The file CLI requires a prior `npm run build`; it prints masked text and a
  metadata-only audit summary, never the original file contents.
- Phase 3 adds worker-based prompt/paste scanning, a Shadow DOM review dialog,
  popup/options controls, and a per-site status badge. Failed prompt scans block
  sending; IP detection remains opt-in by default.
- Prompt and paste scans run in the MV3 extension service worker via local
  runtime messages because Chrome blocks content-script-created extension
  workers across the page-origin boundary. Scanned text is not persisted.
- Image redaction uses a local BlazeFace model and English Tesseract OCR in a
  dedicated worker. Fast skips image detection, Balanced detects faces, Deep
  adds OCR, and Auto caps Deep to Balanced. OCR text is used only in memory to
  produce masked regions; results contain counts/types and the redacted image.
- Image files are limited to PNG/JPEG/WebP, 20 MB compressed, 40 MP decoded,
  and 20,000 pixels per dimension. Models, OCR data, and licenses are bundled
  into the extension build rather than fetched at runtime.
- The Phase 5 network guard wraps page `fetch` and `XMLHttpRequest` calls for
  supported destinations, scanning string POST/PUT/PATCH bodies up to 64 KiB.
  Strict (default) masks findings before sending; Warn alerts but allows the
  original; Audit allows and records metadata. The scanner fails open on
  errors/timeouts, and unsupported or oversized bodies pass unchanged.
- Network history is capped at 200 local records containing only site, method,
  mode, outcome, duration, and entity counts. The options page provides a
  dashboard, JSON export, and clear action; request URLs and bodies are never
  stored.
- The phone PWA supports local text and image redaction, tier and mask-style
  controls, and per-session metadata-only JSON/CSV audit exports. Raw text,
  images, and Android share payloads remain in memory and are not persisted.
- The PWA reuses the extension's image worker and bundles its model/OCR assets
  locally. Its service worker precaches the production app shell and caches
  tier-specific vision assets when first used; cache responses are normalized
  so offline module and stylesheet loads work with compressed hosting
  responses.
- The PWA's Android share target accepts text and PNG/JPEG/WebP files through a
  transient service-worker message bridge. Browser multipart share-target,
  offline text redaction, and offline image redaction passed smoke checks.
- Phase 7 adds opt-in, context-labeled name and street-address heuristics
  (`NAME`/`ADDRESS`) and exposes those entities in extension settings. They
  default off to limit heuristic false positives. The core accepts an
  asynchronous NER adapter only in Deep mode and validates its ranges,
  confidence, and entity types before masking.
- Reversible token mappings remain caller-owned in-memory vaults. The PWA uses
  a random session namespace, permits explicit local restoration, and provides
  a clear-vault action. Clearing does not reuse token numbers within that
  session; raw values are not written to audit records.
- Phase 8 adds a fabricated labeled dataset with exact-span micro/macro
  reporting, a root `npm run evaluate` command, Node throughput timing, and
  pathological-input regression coverage. These metrics characterize only
  the small synthetic fixture and are not production accuracy claims.
- Phase 9 adds a loopback-only fake KYC page/server, architecture and threat
  model documentation, a judge walkthrough, a release checklist, and
  `npm run audit:build` for generated local asset references and manifests.
  Production build, all workspace tests, lint, formatting, production
  dependency audit, synthetic evaluation, and built-URL audit passed. The demo
  serves its static page and fixed response locally and rejects POST bodies.
- The PWA image workflow now accepts an explicit manual region for whole-card
  masking. It works without OCR/models in Fast mode; processing remains local.
- Phase 10 adds an optional all-HTTP/HTTPS permission flow for generic
  browser-based AI sites. It remains off by default; generic scanning is gated
  by an explicit popup toggle and field-label heuristics, while the page
  network bridge remains restricted to configured sites.

## Known issues / TODO

- The unpacked extension passed a Chrome localhost smoke test covering masked
  submission, paste masking/undo, and double-confirmed original sending. The
  live ChatGPT page could not be reached from this environment, so supported
  AI-site selector compatibility remains unverified.
- Deep-mode OCR and Balanced-mode face detection passed local Chrome checks;
  the synthetic OCR test made no external HTTP(S) requests. The screenshot
  button's captured-PNG-to-local-redaction handoff has a popup regression
  test; actual toolbar-triggered capture still needs a browser UI check because
  headless Chrome's DevTools endpoint could not open the extension action.
- The network guard passed localhost Chrome checks for strict masking,
  warn/audit pass-through, XHR masking, and metadata-only persistence. It is
  best-effort page API interception; streams, binary bodies, and page-overridden
  `fetch`/XHR methods are not covered and may bypass inspection.
- The network scan budget is 2.5 seconds, with a 3-second page-bridge deadline,
  to tolerate extension-worker cold starts. Errors/timeouts still fail open;
  verify the page no longer reports a scan failure before sending real data.
- Native Android share chooser behavior still needs verification on an Android
  device; the PWA share-target POST and in-memory handoff passed a browser smoke
  check.
- Context-dependent identification documents can vary by issuer/region; the
  current patterns are conservative heuristics, not authoritative verification.
- Full-card boundaries are not inferred automatically. In the PWA, select the
  complete document rectangle manually or mask the entire image, then inspect
  the output before sharing.
- PWA audit history is intentionally kept in memory for the current session;
  persistent text/image audit history is not implemented.
- No model-backed NER implementation is bundled yet. The optional Deep-mode
  adapter interface is ready for an offline model provider; any heavy adapter
  should run inference in a worker.
- The evaluation timing is a Node baseline. Mobile browser performance must be
  profiled separately on target devices; procedure and measurement caveats are
  documented in `docs/performance.md`.
- The Phase 9 KYC demo uses fabricated values only and its fixed mock endpoint
  receives no form content. The built-URL audit must be run after `npm run
build`; it checks output references but does not replace review of newly
  introduced browser permissions or code paths.
- Generic AI-site support is heuristic and has not been verified against live
  third-party sites; native apps and pages with unrecognized prompt controls
  remain unsupported. Broad host permission requires an explicit Chrome
  confirmation and can be removed when the toggle is disabled.

## Next step

Verify generic prompt-field compatibility on representative browser AI sites
before packaging. Use `docs/demo-guide.md` for the synthetic judge walkthrough
and repeat `docs/release-checklist.md` before publishing.
