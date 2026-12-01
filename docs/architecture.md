# Architecture

PrivacyShield is split into a platform-independent TypeScript core and browser
clients:

- `packages/core` implements local text detection, original-text offsets,
  masking, metadata audit construction, tier selection, image redaction plans,
  contextual name/address heuristics, and token-vault primitives. It does not
  import browser or Chrome APIs.
- `apps/extension` is a Chrome Manifest V3 client. Text scans are sent to its
  extension service worker, while image face detection and OCR run in a
  dedicated worker. Its document-start MAIN-world wrapper inspects a limited
  subset of page `fetch`/XHR calls and exchanges decisions with an isolated
  content script.
- `apps/pwa` provides mobile text and image flows. Text scanning uses the core;
  image processing reuses the extension worker bundle. A service worker caches
  the app shell and only caches local vision assets when those assets are
  needed. The Android share target passes its payload through an in-memory
  service-worker message.
- `demo` serves a fabricated KYC-style page and a fixed mock response from
  `127.0.0.1`. The page never posts user-entered prompt text.
- `eval` contains the synthetic labeled evaluation and static built-URL audit.

## Data flow and retention

Text exists transiently in the editing page and during local scanning. A
redaction result contains masked text, findings, and an audit record. Audit
records retain entity types/counts, offsets, confidence, validators, duration,
and salted truncated hashes; they do not contain matched values. PWA text/image
audit history and reversible token mappings remain in page memory. Network
audit history is bounded and metadata-only in extension storage.

Image bytes are passed to a local worker. OCR text is used in memory to locate
regions and is not included in the output audit. Redacted image bytes remain
local for preview/download. In the PWA, users can add a manually selected
rectangle for a complete document/card area; the worker clips it to image
bounds and blacks out the selected region without requiring OCR or a model.

## Offline assets

Extension models, worker scripts, OCR runtime and language data are copied into
its build. The PWA ships the same files locally; the service worker caches
large model/OCR assets only when a scan first needs them. No runtime model,
font, script, or language-data CDN is used.
