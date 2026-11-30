import { cp, mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const extensionRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const repositoryRoot = resolve(extensionRoot, "../..");
const nodeModules = resolve(repositoryRoot, "node_modules");
const output = process.argv[2]
  ? resolve(repositoryRoot, process.argv[2])
  : resolve(extensionRoot, "dist");

const assets = [
  [
    resolve(nodeModules, "@vladmandic/human/models/blazeface.json"),
    resolve(output, "models/blazeface.json"),
  ],
  [
    resolve(nodeModules, "@vladmandic/human/models/blazeface.bin"),
    resolve(output, "models/blazeface.bin"),
  ],
  [
    resolve(nodeModules, "tesseract.js/dist/worker.min.js"),
    resolve(output, "vision/worker.min.js"),
  ],
  [
    resolve(nodeModules, "tesseract.js-core/tesseract-core-lstm.wasm.js"),
    resolve(output, "vision/tesseract-core-lstm.wasm.js"),
  ],
  [
    resolve(nodeModules, "tesseract.js-core/tesseract-core-lstm.wasm"),
    resolve(output, "vision/tesseract-core-lstm.wasm"),
  ],
  [
    resolve(
      nodeModules,
      "@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz",
    ),
    resolve(output, "vision/eng.traineddata.gz"),
  ],
  [
    resolve(nodeModules, "@vladmandic/human/LICENSE"),
    resolve(output, "vision/LICENSE-human.txt"),
  ],
  [
    resolve(nodeModules, "tesseract.js/LICENSE.md"),
    resolve(output, "vision/LICENSE-tesseract.txt"),
  ],
  [
    resolve(nodeModules, "tesseract.js-core/LICENSE"),
    resolve(output, "vision/LICENSE-tesseract-core.txt"),
  ],
];

for (const [source, destination] of assets) {
  await mkdir(dirname(destination), { recursive: true });
  await cp(source, destination);
}

await writeFile(
  resolve(output, "vision/NOTICE.txt"),
  [
    "PrivacyShield bundles the following local image-processing assets:",
    "- @vladmandic/human 3.3.6 face detector (MIT; see LICENSE-human.txt)",
    "- Tesseract.js 7.0.0 and tesseract.js-core 7.0.0 (Apache-2.0; see LICENSE-tesseract*.txt)",
    "- @tesseract.js-data/eng 1.0.0 English OCR data (MIT)",
    "",
  ].join("\n"),
);
