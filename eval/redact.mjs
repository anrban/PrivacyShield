import { readFile } from "node:fs/promises";

import { redact } from "../packages/core/dist/index.js";

const filePath = process.argv[2];

if (!filePath) {
  console.error("Usage: npm run redact:file -- <text-file>");
  process.exitCode = 2;
} else {
  const text = await readFile(filePath, "utf8");
  const { sanitized, audit } = await redact(text, { mode: "fast" });

  process.stdout.write(`${sanitized}\n\nAudit summary:\n`);
  process.stdout.write(
    `${JSON.stringify(
      {
        summary: audit.summary,
        findingCount: audit.items.length,
        mode: audit.mode,
        durationMs: audit.durationMs,
        networkCallsMade: audit.networkCallsMade,
      },
      null,
      2,
    )}\n`,
  );
}
