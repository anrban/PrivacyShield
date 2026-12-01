# PrivacyShield

PrivacyShield is a local-first PII and credential redactor for browser agents.
It is designed to scan text and images on-device before they are sent to cloud
AI, with metadata-only audit records.

## Development

Requirements: Node.js 20+ and npm.

```sh
npm install
npm run build
npm test
npm run dev:ext
npm run dev:pwa
```

The extension build is written to `apps/extension/dist`. To try it in Chrome,
open `chrome://extensions`, enable Developer mode, and choose **Load unpacked**
with that directory. The Phase 3 extension protects prompt submission and paste
on supported ChatGPT, Claude, Gemini, Perplexity, and localhost pages. It scans
in the MV3 extension service worker, previews detected items in a review dialog,
and provides site/entity settings from the popup and options page. A scan
failure blocks submission rather than sending unreviewed text. Chrome smoke
tests on localhost passed for masked submission, paste masking/undo, and the
double-confirm original-send flow. Live AI-site selectors still need
verification; ChatGPT was unreachable from the test environment.

The popup also redacts PNG, JPEG, and WebP files (up to 20 MB), or a screenshot
of the active tab. Balanced mode detects faces; Deep mode also runs local
English OCR to find and mask sensitive text. Fast mode skips image detection,
and Auto does not enable OCR. The face model, OCR engine, and language data are
bundled locally during the extension build; image contents and OCR text are not
uploaded or persisted.

The phone-friendly PWA is started with `npm run dev:pwa` and built with
`npm run build --workspace @privacyshield/pwa`. It supports local text
redaction, image upload/redaction, Fast/Balanced/Deep/Auto tiers, and JSON/CSV
metadata-only audit exports. Balanced detects faces; Deep also runs local
English OCR. The service worker precaches the app shell and caches vision
assets locally on first use for later offline image scans. Android's share
target accepts text and PNG/JPEG/WebP files; shared content is passed to the
page in memory and is not stored. To hide a complete Aadhaar, PAN card, or
passport, drag over the full document in the source preview; the selected
rectangle is blacked out in addition to automatic face/text masks. You can
also choose **Mask entire image**. Manual masking works in Fast mode and stays
on-device.

The extension protects ChatGPT, Claude, Gemini, and Perplexity by default.
For other browser-based AI sites, open the extension popup and enable
**Protect prompt fields on all websites**. Chrome will ask for optional access
to HTTP/HTTPS sites; this is off by default. When enabled, the extension uses
local field-label heuristics to find likely prompt boxes and scans only those
fields. Refresh the current page after granting access. Coverage depends on
each site's page structure, and native desktop/mobile AI apps are not accessible
to a browser extension.

The extension's Network firewall setting applies to string-bodied POST, PUT,
and PATCH requests made with `fetch` or `XMLHttpRequest` to supported AI
destinations. Strict mode (the default) masks findings before sending; Warn
notifies and allows the original request; Audit allows it and records metadata.
Bodies over 64 KiB, unsupported body types, scan errors, and timeouts are
allowed unchanged. The options page shows and exports the latest 200 metadata-
only events; it does not store request URLs, bodies, or matched values.

This is best-effort page API interception, not a browser-level network proxy.
Binary/streaming requests and traffic sent through APIs outside the guarded
`fetch`/XHR methods are not inspected, and a page can replace those methods.

## Core API

The shared TypeScript core exports `scan(text, options)` and `redact(text,
options)`. It currently detects checksum-validated Aadhaar and payment cards,
PAN, email, phone, UPI, IFSC, contextual bank/passport/voter/license/GSTIN/DOB
values, credentials, and opt-in IP addresses. Optional, context-labeled name
and street-address heuristics are available through
`includeNamesAndAddresses`; they are disabled by default because heuristics can
produce false positives. A pluggable asynchronous `NerAdapter` can add
model-backed `NAME`/`ADDRESS` findings only in Deep mode. No NER model is
bundled; adapters must run locally and should delegate heavy inference to a
worker.

`redact` supports full, partial, and token masks. By default, each call creates
a fresh in-memory token vault. Pass an `InMemoryTokenVault` to retain
session-scoped mappings and call `restoreTokens` only when intentionally
restoring a result. The PWA offers this as an explicit action; its mappings use
a random session namespace and are cleared when the page closes or the vault
is cleared. Token values are never included in audit records or exports.

```ts
import { redact, scan } from "@privacyshield/core";

const findings = scan(text);
const { sanitized, audit } = await redact(text, {
  maskStyle: "partial",
  mode: "fast",
});
```

`redact` is asynchronous because it builds salted SHA-256 audit hashes with
Web Crypto. The audit record contains detection metadata and hashes, never raw
matched values. To use the local file harness after building:

```sh
npm run build
npm run redact:file -- ./sample.txt
```

Run the synthetic detection evaluation with `npm run evaluate`. It prints
precision/recall/F1 and local throughput for a small fake-only dataset; see
`docs/performance.md` for how to interpret it and profile on devices.

Run `npm run demo` and open `http://localhost:4175` for the synthetic KYC
walkthrough. It serves only on loopback and never sends the prompt contents.
After a production build, `npm run audit:build` checks built HTML, CSS,
JavaScript module/worker references, and application manifests for missing or
non-local assets. See `docs/demo-guide.md`, `docs/architecture.md`,
`docs/threat-model.md`, and `docs/release-checklist.md`.

See `BUILD_PLAN.md` for the phased implementation and `PROGRESS.md` for status.
