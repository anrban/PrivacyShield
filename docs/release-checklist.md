# Release checklist

- [ ] Confirm all fixture and demo data is synthetic.
- [ ] Run `npm test` and `npm run build`.
- [ ] Run `npm run lint` and `npm run format:check`.
- [ ] Run `npm audit --omit=dev --audit-level=moderate`.
- [ ] Run `npm run evaluate`; report the dataset size and synthetic-only scope
      alongside metrics.
- [ ] Run `npm run audit:build` after the production build.
- [ ] Verify extension manifests list only required local scripts and declared
      host permissions; manually review any new permission.
- [ ] Confirm HTTP/HTTPS all-site access remains optional and disabled until
      explicitly enabled from the popup; verify disabling it revokes access.
- [ ] Verify PWA HTML and manifest reference same-origin assets and large
      models remain lazy-cached.
- [ ] Confirm audit exports contain metadata only and no prompt, OCR, image, or
      reversible-token values.
- [ ] Re-run the local mock demo and confirm it never transmits prompt text.
- [ ] Keep unverified live-site/device behavior documented; do not describe the
      best-effort network guard as a browser-level proxy.
