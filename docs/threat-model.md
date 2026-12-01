# Threat model and limitations

## Security goals

- Detect and mask supported PII/credential patterns before supported user
  actions send or copy text.
- Keep scanning, OCR, face detection, tokens, and audit history local.
- Avoid retaining or exporting raw matched values in audit records.
- Keep image analysis and optional model inference out of the UI thread.

## Assumptions

- The device, browser, operating system, and installed extension package are
  not already compromised.
- Users choose synthetic data for demos and understand that heuristics are not
  authoritative identity verification.
- Extension permissions and supported-site host access are reviewed before
  installation.

## Known gaps

- Text detectors are conservative pattern/checksum rules. Contextual
  name/address detection is opt-in and may miss values or produce false
  positives. There is no bundled model-backed NER provider.
- The extension protects supported prompt/paste paths and best-effort wraps
  page `fetch`/XHR for supported domains and simple string request bodies. It is
  not a browser-wide proxy. Streams, binary bodies, other networking APIs,
  page-overridden methods, and unlisted sites can bypass inspection.
- Network scanning fails open after errors/timeouts by design; the UI reports
  that the body was allowed unchanged.
- Image detection can miss faces or text. Balanced mode detects faces; Deep
  mode adds OCR. Users should inspect the redacted output before sharing.
- Toolbar-triggered screenshot capture and the native Android share chooser
  still need device/browser verification.
- Browser memory is not a secure enclave. Clearing the PWA token vault or
  closing the page removes mappings from application memory, but cannot erase
  copies made elsewhere by the user or browser.
- The local demo intentionally sends no prompt to its mock endpoint.

## Audit guarantees

Audit records are constructed from allowlisted metadata. They do not include
raw request bodies, OCR text, token mappings, or matched values. The PWA keeps
its text/image audit list in memory; extension network audit entries are
bounded before local storage.
