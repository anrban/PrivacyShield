import type { AuditRecord } from "@privacyshield/core";

const HEADERS = [
  "id",
  "timestamp",
  "source",
  "mode",
  "type",
  "count",
  "start",
  "end",
  "confidence",
  "validator",
  "maskStyle",
  "hash",
  "durationMs",
  "networkCallsMade",
];

export function buildAuditCsv(records: readonly AuditRecord[]): string {
  const rows = records.flatMap((record) => {
    if (record.items.length > 0) {
      return record.items.map((item) => [
        record.id,
        record.timestamp,
        record.source,
        record.mode,
        item.type,
        record.summary[item.type] ?? 0,
        item.start,
        item.end,
        item.confidence,
        item.validator,
        item.maskStyle,
        item.hash,
        record.durationMs,
        record.networkCallsMade,
      ]);
    }

    const summaries = Object.entries(record.summary);
    return (
      summaries.length > 0 ? summaries : [["", 0] as [string, number]]
    ).map(([type, count]) => [
      record.id,
      record.timestamp,
      record.source,
      record.mode,
      type,
      count,
      "",
      "",
      "",
      "",
      "",
      "",
      record.durationMs,
      record.networkCallsMade,
    ]);
  });

  return [HEADERS, ...rows].map((row) => row.map(csvCell).join(",")).join("\n");
}

function csvCell(value: string | number): string {
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}
