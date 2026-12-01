import { readFile } from "node:fs/promises";
import { performance } from "node:perf_hooks";
import { scan } from "../packages/core/dist/index.js";

const dataset = JSON.parse(
  await readFile(new URL("./synthetic-dataset.json", import.meta.url), "utf8"),
);
const expectedSamples = dataset.cases;
const perType = new Map();
let truePositives = 0;
let falsePositives = 0;
let falseNegatives = 0;
let totalCharacters = 0;

for (const sample of expectedSamples) {
  if (
    typeof sample.id !== "string" ||
    typeof sample.text !== "string" ||
    !Array.isArray(sample.expected)
  ) {
    throw new TypeError("Synthetic evaluation case has an invalid shape");
  }
  totalCharacters += sample.text.length;
  const expected = sample.expected.map((label) => {
    const start = sample.text.indexOf(label.value);
    if (
      typeof label.type !== "string" ||
      typeof label.value !== "string" ||
      start < 0 ||
      sample.text.indexOf(label.value, start + 1) >= 0
    ) {
      throw new TypeError(`Invalid or ambiguous label in case ${sample.id}`);
    }
    return { type: label.type, start, end: start + label.value.length };
  });
  const actual = scan(sample.text, sample.options);
  const unmatched = [...expected];

  for (const finding of actual) {
    const typeCounts = perType.get(finding.type) ?? {
      truePositives: 0,
      falsePositives: 0,
      falseNegatives: 0,
    };
    const index = unmatched.findIndex(
      (label) =>
        label.type === finding.type &&
        label.start === finding.start &&
        label.end === finding.end,
    );
    if (index >= 0) {
      unmatched.splice(index, 1);
      truePositives += 1;
      typeCounts.truePositives += 1;
    } else {
      falsePositives += 1;
      typeCounts.falsePositives += 1;
    }
    perType.set(finding.type, typeCounts);
  }

  for (const label of unmatched) {
    falseNegatives += 1;
    const typeCounts = perType.get(label.type) ?? {
      truePositives: 0,
      falsePositives: 0,
      falseNegatives: 0,
    };
    typeCounts.falseNegatives += 1;
    perType.set(label.type, typeCounts);
  }
}

const iterations = 30;
const durations = [];
for (let iteration = 0; iteration < iterations; iteration += 1) {
  const started = performance.now();
  for (const sample of expectedSamples) scan(sample.text, sample.options);
  durations.push(performance.now() - started);
}
durations.sort((left, right) => left - right);
const medianMs = durations[Math.floor(durations.length / 2)] ?? 0;

const metrics = (tp, fp, fn) => {
  const precision = tp + fp === 0 ? 0 : tp / (tp + fp);
  const recall = tp + fn === 0 ? 0 : tp / (tp + fn);
  return {
    truePositives: tp,
    falsePositives: fp,
    falseNegatives: fn,
    precision: round(precision),
    recall: round(recall),
    f1: round(
      precision + recall === 0
        ? 0
        : (2 * precision * recall) / (precision + recall),
    ),
  };
};

const perEntity = Object.fromEntries(
  [...perType.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([type, counts]) => [type, metrics(...Object.values(counts))]),
);

console.log(
  JSON.stringify(
    {
      datasetVersion: dataset.version,
      caseCount: expectedSamples.length,
      negativeCaseCount: expectedSamples.filter(
        (sample) => sample.expected.length === 0,
      ).length,
      labeledFindings: truePositives + falseNegatives,
      overall: metrics(truePositives, falsePositives, falseNegatives),
      perEntity,
      benchmark: {
        iterations,
        medianMs: round(medianMs),
        throughputMegacharactersPerSecond:
          medianMs === 0
            ? 0
            : round(((totalCharacters / medianMs) * 1000) / 1_000_000),
      },
    },
    null,
    2,
  ),
);

function round(value) {
  return Number(value.toFixed(4));
}
