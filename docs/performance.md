# Evaluation and performance

## Synthetic detector evaluation

Run this from the repository root after installing dependencies:

```sh
npm run evaluate
```

The command builds `packages/core`, evaluates `eval/synthetic-dataset.json`,
and prints aggregate and per-entity precision, recall, and F1 plus median scan
time and throughput. A finding counts as correct only when both entity type
and original-text offsets match the label. The dataset contains fabricated
values and near-miss cases; never add real personal data or credentials.

This small smoke dataset is useful for detecting regressions, not for claiming
real-world detector accuracy. Its class balance and examples do not represent
the prevalence, spelling variation, languages, or document quality seen in
production. Treat reported metrics as a check on this fixture only.

## Performance checks

The core test suite includes:

- A one-megabyte mixed-text scan with a 300 ms ceiling.
- Repeated contextual name/address near-misses with a two-second ceiling.
- `npm run evaluate`, which runs 30 complete dataset scans and reports median
  wall-clock time and megacharacters per second.

Benchmark results depend on CPU load, runtime, power mode, and device
temperature. Use the same Node version, device, and power conditions when
comparing runs. The evaluator's Node throughput is not a mobile-browser result.

For a browser/device check, build and serve the PWA locally, warm the local
models with one image scan, then use browser developer tools to profile the
same synthetic input on each device. Record the device, browser/runtime,
processing tier, input size, and median of at least five runs. Keep image/text
fixtures synthetic and local. Do not send profile traces containing real user
content to external services.
