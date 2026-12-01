# Judge/demo guide

## Local synthetic KYC demo

Requirements: Node.js 20+ and the repository dependencies.

```sh
npm install
npm run build
npm run demo
```

Open `http://localhost:4175`. The server binds to loopback only. Its canned
`GET /mock-response` route returns a fixed message; it rejects all non-GET
requests and never reads or stores prompt bodies.

To show the extension flow:

1. In Chrome, open `chrome://extensions`, enable Developer mode, and choose
   **Load unpacked** → `apps/extension/dist`.
2. Open the PrivacyShield extension popup, enable protection for `localhost`,
   and leave the default sensitive-entity detections enabled.
3. Optional: open extension settings and enable `NAME` and `ADDRESS` to
   demonstrate the contextual heuristics.
4. Reload `http://localhost:4175`, click **Review with local mock**, and show
   the review dialog. Choose masking and confirm the page shows the fixed mock
   message.
5. Demonstrate that no prompt is sent: the only page request after approval is
   `GET /mock-response`, which contains no prompt. The page source explicitly
   cancels form submission.

The prefilled applicant is entirely fabricated. Never paste real identity data
or credentials into a demo.

## PWA demo

For the PWA build and offline walkthrough, follow the project README's local
preview commands. Use fake email text and a synthetic image. Model assets are
cached locally on first use; no model is downloaded from a CDN. To demonstrate
full-document hiding, drag a rectangle around the entire synthetic ID card in
the source preview (or choose **Mask entire image**) before processing. The
selected area is blacked out locally, even in Fast mode.

## Be transparent

Describe the network feature as best-effort page API inspection, not a
browser-wide firewall. State that live AI-site selectors, toolbar screenshot
capture, and the Android native share chooser still require external device
verification.
