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
page in memory and is not stored.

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
values, credentials, and opt-in IP addresses. `redact` supports full, partial,
and per-run token masks; token values remain in memory only.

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

See `BUILD_PLAN.md` for the phased implementation and `PROGRESS.md` for status.
Optional NER, evaluation, and the demo kit remain for later phases.
