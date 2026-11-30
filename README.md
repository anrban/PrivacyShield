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
uploaded or persisted. The PWA development server is started by
`npm run dev:pwa`.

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
Network firewalling and the phone PWA remain for later phases.
