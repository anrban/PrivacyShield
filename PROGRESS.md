# PROGRESS

## Phase checklist

- [x] Phase 0: Scaffold and tooling
- [x] Phase 1: Core text engine (validators + detectors + masking)
- [x] Phase 2: Audit log + tiers + test harness
- [ ] Phase 3: Chrome extension MVP (implementation complete; browser
      acceptance pending)
- [ ] Phase 4: Image redaction (faces + OCR + regions)
- [ ] Phase 5: Network firewall layer + proof UI
- [ ] Phase 6: PWA for phones
- [ ] Phase 7: Optional NER + reversible tokens
- [ ] Phase 8: Evaluation, benchmarks, performance tuning
- [ ] Phase 9: Demo kit, docs, slides, final polish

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
  context is nearby; GSTIN validation uses the base-36 weighted checksum.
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

## Known issues / TODO

- Chrome unpacked-install and supported-site prompt/paste smoke tests have not
  been run; selector compatibility may need adjustment as those sites change.
- Live PWA checks require a browser.
- Context-dependent identification documents can vary by issuer/region; the
  current patterns are conservative heuristics, not authoritative verification.
- The audit and tier APIs are ready, but extension/PWA integration and persisted
  audit-history UI remain for later phases.

## Next step

Load the unpacked extension in Chrome and smoke-test prompt submission and paste
on localhost plus one supported AI site with synthetic data. Then mark Phase 3
complete and begin Phase 4.
