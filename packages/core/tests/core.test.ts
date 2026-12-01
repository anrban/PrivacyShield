import { describe, expect, it, vi } from "vitest";

import {
  AuditSession,
  InMemoryTokenVault,
  WebCryptoAuditProvider,
  buildAuditRecord,
  detectTier,
  gstinCheck,
  isHighEntropy,
  luhnCheck,
  redact,
  restoreTokens,
  runMicroBenchmark,
  scan,
  shannonEntropy,
  toCsv,
  toJson,
  verhoeffCheck,
} from "../src/index.js";

function makeAadhaar(prefix = "23456789012"): string {
  for (let digit = 0; digit <= 9; digit += 1) {
    const candidate = `${prefix}${digit}`;
    if (verhoeffCheck(candidate)) return candidate;
  }
  throw new Error("Could not generate test Aadhaar");
}

function makeCard(prefix = "411111111111111"): string {
  for (let digit = 0; digit <= 9; digit += 1) {
    const candidate = `${prefix}${digit}`;
    if (luhnCheck(candidate)) return candidate;
  }
  throw new Error("Could not generate test card");
}

function makeGstin(): string {
  const prefix = "27ABCDE1234F1Z";
  for (const digit of "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ") {
    const candidate = `${prefix}${digit}`;
    if (gstinCheck(candidate)) return candidate;
  }
  throw new Error("Could not generate test GSTIN");
}

function findingTypes(value: string, includeIp = false): string[] {
  return scan(value, { includeIp }).map((finding) => finding.type);
}

describe("checksum and entropy validators", () => {
  it("validates and rejects Luhn card numbers", () => {
    const card = makeCard();
    expect(luhnCheck(card)).toBe(true);
    expect(
      luhnCheck(`${card.slice(0, -1)}${(Number(card.at(-1)) + 1) % 10}`),
    ).toBe(false);
    expect(luhnCheck("4111 1111 1111 111")).toBe(false);
  });

  it("validates Verhoeff Aadhaar numbers and rejects altered checksums", () => {
    const aadhaar = makeAadhaar();
    expect(aadhaar).toMatch(/^[2-9]\d{11}$/);
    expect(verhoeffCheck(aadhaar)).toBe(true);
    expect(
      verhoeffCheck(
        `${aadhaar.slice(0, -1)}${(Number(aadhaar.at(-1)) + 1) % 10}`,
      ),
    ).toBe(false);
    expect(verhoeffCheck("12345678901")).toBe(false);
  });

  it("validates GSTIN checksum and calculates Shannon entropy", () => {
    const gstin = makeGstin();
    expect(gstinCheck(gstin)).toBe(true);
    expect(gstinCheck("27AAPFU0939F1ZV")).toBe(true);
    expect(
      gstinCheck(`${gstin.slice(0, -1)}${gstin.endsWith("0") ? "1" : "0"}`),
    ).toBe(false);
    expect(shannonEntropy("aaaaaaaa")).toBe(0);
    expect(isHighEntropy("a".repeat(32))).toBe(false);
    expect(isHighEntropy("A1b2C3d4E5f6G7h8J9k0LmN1")).toBe(true);
  });
});

describe("PII and credential detection", () => {
  it("detects Verhoeff Aadhaar and supports spaced and Unicode digits", () => {
    const aadhaar = makeAadhaar();
    expect(findingTypes(`ID ${aadhaar}`)).toContain("AADHAAR");
    expect(
      findingTypes(
        `Aadhaar: ${aadhaar.slice(0, 4)}-${aadhaar.slice(4, 8)}-${aadhaar.slice(8)}`,
      ),
    ).toContain("AADHAAR");

    const devanagari = aadhaar.replace(/\d/g, (digit) =>
      String.fromCharCode("०".charCodeAt(0) + Number(digit)),
    );
    const text = `पहचान ${devanagari}`;
    const finding = scan(text).find((item) => item.type === "AADHAAR");
    expect(finding).toMatchObject({
      start: text.indexOf(devanagari),
      end: text.indexOf(devanagari) + devanagari.length,
    });
  });

  it("does not detect invalid Aadhaar checksums without strong context", async () => {
    const aadhaar = makeAadhaar();
    const invalid = `${aadhaar.slice(0, -1)}${(Number(aadhaar.at(-1)) + 1) % 10}`;
    expect(findingTypes(invalid)).not.toContain("AADHAAR");
    expect(findingTypes(`Aadhaar number ${invalid}`)).toContain("AADHAAR");
    const misspelledContext = `adhar number ${invalid}`;
    expect(findingTypes(misspelledContext)).toContain("AADHAAR");
    expect((await redact(misspelledContext)).sanitized).not.toContain(invalid);
    expect(findingTypes("Order 123456789012")).not.toContain("AADHAAR");
  });

  it("detects PAN only when the holder type is valid", () => {
    expect(findingTypes("PAN ABCPD1234F")).toContain("PAN");
    expect(findingTypes("ABCDX1234F")).not.toContain("PAN");
    expect(findingTypes("ABCPD12345")).not.toContain("PAN");
  });

  it("detects issuer-backed Luhn cards and rejects checksum failures", () => {
    const card = makeCard();
    expect(findingTypes(`Card ${card}`)).toContain("CARD");
    expect(findingTypes(makeCard("650000000000000"))).not.toContain("CARD");

    const invalid = `${card.slice(0, -1)}${(Number(card.at(-1)) + 1) % 10}`;
    expect(findingTypes(invalid)).not.toContain("CARD");
    expect(findingTypes(`credit card ${invalid}`)).toContain("CARD");
    expect(findingTypes("Order 4111111111111112")).not.toContain("CARD");
  });

  it("detects pragmatic email addresses and avoids malformed variants", () => {
    expect(findingTypes("Contact person@example.co.in")).toContain("EMAIL");
    expect(findingTypes("broken@@example.com")).not.toContain("EMAIL");
    expect(findingTypes("name@localhost")).not.toContain("EMAIL");
    expect(findingTypes("broken..name@example.com")).not.toContain("EMAIL");
  });

  it("detects Indian and E.164 phone formats", () => {
    expect(findingTypes("Call 9876543210")).toContain("PHONE");
    expect(findingTypes("Call +91 98765-43210")).toContain("PHONE");
    expect(findingTypes("+14155552671")).toContain("PHONE");
    expect(findingTypes("Order 1234567890")).not.toContain("PHONE");
  });

  it("detects known UPI handles and IFSC codes", () => {
    expect(findingTypes("Pay alice@okaxis now")).toContain("UPI");
    expect(findingTypes("alice@unknownbank")).not.toContain("UPI");
    expect(findingTypes("IFSC HDFC0001234")).toContain("IFSC");
    expect(findingTypes("HDFC1234567")).not.toContain("IFSC");
  });

  it("requires nearby context for bank accounts and passports", () => {
    expect(findingTypes("account 123456789012")).toContain("BANK_ACCOUNT");
    expect(findingTypes("reference 123456789012")).not.toContain(
      "BANK_ACCOUNT",
    );
    expect(findingTypes("passport N12345678")).toContain("PASSPORT");
    expect(findingTypes("N12345678")).not.toContain("PASSPORT");
  });

  it("requires context for voter IDs and driving licenses", () => {
    expect(findingTypes("Voter ID ABC1234567")).toContain("VOTER_ID");
    expect(findingTypes("ABC1234567")).not.toContain("VOTER_ID");
    expect(findingTypes("Driving license MH12 20191234567")).toContain(
      "DRIVING_LICENSE",
    );
    expect(findingTypes("MH12 20191234567")).not.toContain("DRIVING_LICENSE");
  });

  it("validates GSTIN checksums and requires context for invalid candidates", () => {
    const gstin = makeGstin();
    expect(findingTypes(`GSTIN ${gstin}`)).toContain("GSTIN");
    const invalid = `${gstin.slice(0, -1)}${gstin.endsWith("0") ? "1" : "0"}`;
    expect(findingTypes(invalid)).not.toContain("GSTIN");
    expect(findingTypes(`GST number ${invalid}`)).not.toContain("GSTIN");
  });

  it("detects real dates of birth only with nearby context", () => {
    expect(findingTypes("DOB: 1992-02-29")).toContain("DOB");
    expect(findingTypes("Born 31/02/1990")).not.toContain("DOB");
    expect(findingTypes("1990-01-01")).not.toContain("DOB");
  });

  it("detects credential patterns and high-entropy secrets", () => {
    const jwt =
      "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.signature12345678";
    const text = [
      "AKIA1234567890ABCDEF",
      "ghp_abcdefghijklmnopqrstuvwxyz1234567890",
      `AIza${"A".repeat(35)}`,
      "xoxb-1234567890-abcdefghijkl",
      jwt,
      "password=hunter2fake",
      "-----BEGIN RSA PRIVATE KEY-----abc123-----END RSA PRIVATE KEY-----",
      "A1b2C3d4E5f6G7h8J9k0LmN1",
    ].join(" ");
    const findings = scan(text);
    expect(
      findings.filter((finding) => finding.type === "SECRET"),
    ).toHaveLength(8);
    expect(findingTypes("AKIA1234")).not.toContain("SECRET");
  });

  it("detects IPv4 and IPv6 only when IP scanning is enabled", () => {
    expect(findingTypes("Connect to 192.168.1.10")).not.toContain("IP");
    expect(findingTypes("Connect to 192.168.1.10", true)).toContain("IP");
    expect(findingTypes("Invalid 999.168.1.10", true)).not.toContain("IP");
    expect(findingTypes("IPv6 2001:db8::1", true)).toContain("IP");
    expect(findingTypes("IPv6 ::1", true)).toContain("IP");
  });
});

describe("redaction engine", () => {
  it("keeps offsets relative to the original text and resolves overlaps", () => {
    const card = makeCard();
    const text = `Account card: ${card}`;
    const findings = scan(text);
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({
      type: "CARD",
      start: text.indexOf(card),
      end: text.indexOf(card) + card.length,
    });
  });

  it("supports full and partial masks", async () => {
    const aadhaar = makeAadhaar();
    expect((await redact(aadhaar)).sanitized).toBe("[AADHAAR]");
    expect((await redact(aadhaar, { maskStyle: "partial" })).sanitized).toBe(
      `XXXX XXXX ${aadhaar.slice(-4)}`,
    );
    expect(
      (
        await redact("PAN ABCPD1234F", {
          maskStyle: "partial",
        })
      ).sanitized,
    ).toBe("PAN XXXXX****X");
  });

  it("reuses deterministic tokens within a run and exposes only caller-owned vault", async () => {
    const aadhaar = makeAadhaar();
    const vault = new InMemoryTokenVault();
    const result = await redact(`${aadhaar} and ${aadhaar}`, {
      maskStyle: "token",
      tokenVault: vault,
    });
    expect(result.sanitized).toBe("[AADHAAR_1] and [AADHAAR_1]");
    expect(vault.getValue("[AADHAAR_1]")).toBe(aadhaar);
    vault.clear();
    expect(vault.getValue("[AADHAAR_1]")).toBeUndefined();
  });

  it("uses isolated token namespaces and restores known tokens only from memory", async () => {
    const vault = new InMemoryTokenVault("session-a1");
    const email = "token.person@example.test";
    const result = await redact(email, {
      maskStyle: "token",
      tokenVault: vault,
    });

    expect(result.sanitized).toBe("[EMAIL_session-a1_1]");
    expect(JSON.stringify(result.audit)).not.toContain(email);
    expect(
      restoreTokens(`${result.sanitized} [EMAIL_session-b2_1]`, vault),
    ).toBe(`${email} [EMAIL_session-b2_1]`);
    vault.clear();
    expect(restoreTokens(result.sanitized, vault)).toBe(result.sanitized);
    expect(vault.getOrCreate("EMAIL", email)).toBe("[EMAIL_session-a1_2]");
    expect(() => new InMemoryTokenVault("session]1")).toThrow(RangeError);
  });

  it("detects names and street addresses only when heuristics are enabled", async () => {
    const text = "Name: Ada Lovelace\nAddress: 10 Downing Street, London";
    expect(scan(text)).toHaveLength(0);
    expect(
      scan(text, { enabledEntities: ["NAME"] }).map(({ type }) => type),
    ).toEqual(["NAME"]);
    const result = await redact(text, {
      includeNamesAndAddresses: true,
      maskStyle: "full",
    });
    expect(result.sanitized).toBe("Name: [NAME]\nAddress: [ADDRESS]");
    expect(JSON.stringify(result.audit)).not.toContain("Ada Lovelace");
    expect(
      result.findings.map(({ type, start, end }) => ({
        type,
        value: text.slice(start, end),
      })),
    ).toEqual([
      { type: "NAME", value: "Ada Lovelace" },
      { type: "ADDRESS", value: "10 Downing Street, London" },
    ]);
    expect(
      scan("Ada Lovelace lives at 10 Downing Street").some(
        ({ type }) => type === "NAME" || type === "ADDRESS",
      ),
    ).toBe(false);
    expect(
      scan("Name: account owner", { includeNamesAndAddresses: true }),
    ).toHaveLength(0);
  });

  it("invokes optional NER adapters only in deep mode and validates candidates", async () => {
    const recognize = vi.fn().mockResolvedValue([
      {
        type: "NAME",
        start: 0,
        end: "Ada Lovelace".length,
        confidence: 0.91,
      },
    ]);
    const adapter = { recognize };

    const balanced = await redact("Ada Lovelace", {
      mode: "balanced",
      nerAdapter: adapter,
    });
    expect(recognize).not.toHaveBeenCalled();
    expect(balanced.findings).toHaveLength(0);

    const deep = await redact("Ada Lovelace", {
      mode: "deep",
      nerAdapter: adapter,
    });
    expect(recognize).toHaveBeenCalledOnce();
    expect(deep.sanitized).toBe("[NAME]");
    expect(deep.audit.summary).toEqual({ NAME: 1 });
    expect(JSON.stringify(deep.audit)).not.toContain("Ada Lovelace");

    await redact("Ada Lovelace", {
      mode: "deep",
      enabledEntities: ["EMAIL"],
      nerAdapter: adapter,
    });
    expect(recognize).toHaveBeenCalledTimes(2);

    await expect(
      redact("Ada", {
        mode: "deep",
        nerAdapter: {
          recognize: async () => [
            { type: "NAME", start: -1, end: 4, confidence: 0.9 },
          ],
        },
      }),
    ).rejects.toThrow(RangeError);
  });

  it("builds metadata-only audit records and exports without raw values", async () => {
    const sensitiveEmail = "audit.person.unique@example.test";
    const text = `Contact ${sensitiveEmail}; again ${sensitiveEmail}`;
    const findings = scan(text);
    const session = new AuditSession(new WebCryptoAuditProvider());
    const record = await buildAuditRecord(
      findings,
      {
        originalText: text,
        source: "text",
        mode: "balanced",
        maskStyle: "partial",
        durationMs: 12,
        networkCallsMade: 0,
      },
      session,
    );
    const json = toJson(record);
    const csv = toCsv(record);

    expect(record).toMatchObject({
      source: "text",
      mode: "balanced",
      summary: { EMAIL: 2 },
      durationMs: 12,
      networkCallsMade: 0,
    });
    expect(record.items[0].hash).toMatch(/^[a-f0-9]{6}$/);
    expect(record.items[1].hash).toBe(record.items[0].hash);
    expect(json).not.toContain(sensitiveEmail);
    expect(csv).not.toContain(sensitiveEmail);
    expect(json).not.toContain(text);
    expect(csv).not.toContain(text);
  });

  it("returns an audit record from redact and honors the selected mode", async () => {
    const result = await redact("Contact user@example.test", {
      mode: "deep",
      maskStyle: "partial",
    });
    expect(result.sanitized).toBe("Contact u***@example.test");
    expect(result.audit.mode).toBe("deep");
    expect(result.audit.items[0].maskStyle).toBe("partial");
    expect(result.audit.summary).toEqual({ EMAIL: 1 });
    expect(result.audit.networkCallsMade).toBe(0);
  });

  it("selects conservative, balanced, and deep tiers from injected capabilities", () => {
    expect(
      detectTier({
        hardwareConcurrency: 8,
        deviceMemory: 8,
        hasWebGPU: true,
        saveData: true,
        benchmarkScore: 100_000,
      }).tier,
    ).toBe("fast");
    expect(
      detectTier({
        hardwareConcurrency: 2,
        deviceMemory: 2,
        hasWebGPU: false,
        saveData: false,
        benchmarkScore: 10_000,
      }).tier,
    ).toBe("fast");
    expect(
      detectTier({
        hardwareConcurrency: 4,
        deviceMemory: 4,
        hasWebGPU: false,
        saveData: false,
        benchmarkScore: 10_000,
      }).tier,
    ).toBe("balanced");
    expect(
      detectTier({
        hardwareConcurrency: 8,
        deviceMemory: 8,
        hasWebGPU: true,
        saveData: false,
        benchmarkScore: 100_000,
      }).tier,
    ).toBe("deep");
    expect(runMicroBenchmark(2)).toBeGreaterThan(0);
    expect(() => runMicroBenchmark(0)).toThrow(RangeError);
  });

  it("filters configured entities and validates confidence thresholds", () => {
    expect(
      scan("a@example.com 9876543210", { enabledEntities: ["EMAIL"] }),
    ).toHaveLength(1);
    expect(() => scan("test", { threshold: 1.1 })).toThrow(RangeError);
  });

  it("scans one megabyte of mixed text under 300 ms", () => {
    const aadhaar = makeAadhaar();
    const block = `Message to person@example.com. Aadhaar ${aadhaar}. Reference REF-12345. `;
    const text = block
      .repeat(Math.ceil(1_000_000 / block.length))
      .slice(0, 1_000_000);
    const started = performance.now();
    scan(text);
    expect(performance.now() - started).toBeLessThan(300);
  });

  it("handles repeated near-miss name and address fields without pathological slowdown", () => {
    const text = "Name: account owner\nAddress: 123 Oak\n".repeat(5_000);
    const started = performance.now();
    const findings = scan(text, { includeNamesAndAddresses: true });

    expect(findings).toHaveLength(0);
    expect(performance.now() - started).toBeLessThan(2_000);
  });
});
