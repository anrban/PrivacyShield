export { scan, redact } from "./engine.js";
export {
  AuditSession,
  WebCryptoAuditProvider,
  buildAuditRecord,
  toCsv,
  toJson,
} from "./audit.js";
export { detectTier, runMicroBenchmark } from "./tiers.js";
export { createImageRedactionPlan, validateImageDimensions } from "./image.js";
export {
  InMemoryTokenVault,
  applyMasking,
  maskValue,
  restoreTokens,
} from "./masking.js";
export { luhnCheck } from "./validators/luhn.js";
export { verhoeffCheck } from "./validators/verhoeff.js";
export { gstinCheck } from "./validators/gstin.js";
export { isHighEntropy, shannonEntropy } from "./validators/entropy.js";
export type {
  EntityType,
  AuditItem,
  AuditMeta,
  AuditRecord,
  AuditSource,
  Finding,
  MaskStyle,
  NerAdapter,
  NerCandidate,
  ProcessingMode,
  RedactOptions,
  RedactResult,
  ScanOptions,
  Severity,
  TokenVault,
} from "./types.js";
export type { AuditCryptoProvider } from "./audit.js";
export type { TierDecision, TierEnvironment } from "./tiers.js";
export type {
  ImageBox,
  ImageRedactionPlan,
  ImageRegion,
  OcrLine,
  OcrWord,
} from "./image.js";

export const version = "0.1.0";
