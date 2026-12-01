import { describe, expect, it } from "vitest";

import manifest from "../src/manifest";

const resolvedManifest = await manifest;
if (typeof resolvedManifest === "function") {
  throw new Error("Expected a static extension manifest.");
}

describe("extension site permissions", () => {
  it("keeps broad HTTP and HTTPS access optional", () => {
    expect(resolvedManifest.optional_host_permissions).toEqual([
      "http://*/*",
      "https://*/*",
    ]);
    expect(resolvedManifest.host_permissions).not.toContain("http://*/*");
    expect(resolvedManifest.host_permissions).not.toContain("https://*/*");
  });

  it("limits the page network bridge to its explicitly supported sites", () => {
    const bridge = resolvedManifest.content_scripts?.find((script) =>
      script.js?.includes("src/network-main.ts"),
    );
    const content = resolvedManifest.content_scripts?.find((script) =>
      script.js?.includes("src/content.ts"),
    );

    expect(bridge?.matches).not.toContain("https://*/*");
    expect(content?.matches).toEqual(["http://*/*", "https://*/*"]);
  });
});
