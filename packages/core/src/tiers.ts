import type { ProcessingMode } from "./types.js";

export interface TierEnvironment {
  hardwareConcurrency?: number;
  deviceMemory?: number;
  hasWebGPU: boolean;
  saveData: boolean;
  benchmarkScore?: number;
}

export interface TierDecision {
  tier: ProcessingMode;
  reason: string;
}

export function runMicroBenchmark(durationMs = 50): number {
  if (!Number.isFinite(durationMs) || durationMs <= 0) {
    throw new RangeError("durationMs must be a positive finite number");
  }

  const start = Date.now();
  const deadline = start + durationMs;
  let state = 0x12345678;
  let iterations = 0;
  do {
    for (let index = 0; index < 10_000; index += 1) {
      state = Math.imul(state ^ index, 1664525) + 1013904223;
    }
    iterations += 10_000;
  } while (Date.now() < deadline);

  return iterations / Math.max(1, Date.now() - start) + (state >>> 0) / 2 ** 32;
}

export function detectTier(environment: TierEnvironment): TierDecision {
  const cpu = environment.hardwareConcurrency ?? 0;
  const memory = environment.deviceMemory ?? 0;

  if (environment.saveData) {
    return { tier: "fast", reason: "Reduced-data preference is enabled." };
  }
  if (cpu < 4 || memory < 4) {
    return {
      tier: "fast",
      reason: "Limited CPU or memory favors the always-available fast tier.",
    };
  }
  const benchmarkScore = environment.benchmarkScore ?? runMicroBenchmark(50);
  if (benchmarkScore < 5_000) {
    return {
      tier: "fast",
      reason: "The local micro-benchmark indicates low processing capacity.",
    };
  }
  if (
    cpu >= 8 &&
    memory >= 8 &&
    environment.hasWebGPU &&
    benchmarkScore >= 50_000
  ) {
    return {
      tier: "deep",
      reason: "CPU, memory, WebGPU, and benchmark results support deep mode.",
    };
  }
  return {
    tier: "balanced",
    reason: "Device capacity supports balanced processing.",
  };
}
