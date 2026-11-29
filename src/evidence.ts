/**
 * Turn the decision log into an EU AI Act Article-14 "evidence-ready" pack:
 * a human-readable Markdown report plus machine-readable JSON, both carrying the
 * chain-integrity verdict. Honest copy only — "evidence-ready", never "compliant".
 */

import { readEntries, verifyLog, type LogEntry } from "./log.js";
import type { Decision3 } from "./policy.js";

export interface EvidenceJson {
  generatedAt: string;
  total: number;
  counts: Record<Decision3, number>;
  integrity: { ok: boolean; brokenAt: number | null };
  entries: LogEntry[];
}

export interface EvidencePack {
  markdown: string;
  json: EvidenceJson;
  integrity: { ok: boolean; brokenAt: number | null };
}

function tally(entries: LogEntry[]): Record<Decision3, number> {
  const counts: Record<Decision3, number> = { allow: 0, deny: 0, review: 0 };
  for (const e of entries) counts[e.decision]++;
  return counts;
}

function renderMarkdown(json: EvidenceJson): string {
  const { counts, total, integrity } = json;
  const verdict = integrity.ok
    ? "✅ Log chain **intact** — no entry has been altered or removed."
    : `❌ Log chain **BROKEN** at entry index ${integrity.brokenAt} — the record has been tampered with.`;

  const rows = json.entries
    .map((e, i) => `| ${i} | ${e.ts} | \`${e.tool}\` | **${e.decision}** | ${e.reason} | \`${e.argsHash.slice(0, 12)}…\` |`)
    .join("\n");

  return `# Agent Oversight Evidence Pack

_Evidence-ready for **EU AI Act Article 14** (human oversight of agent actions). This is an
oversight record, **not** a legal compliance certification or legal advice._

**Generated:** ${json.generatedAt}
**Actions recorded:** ${total}  ·  allow: ${counts.allow}  ·  deny: ${counts.deny}  ·  review: ${counts.review}

## Integrity

${verdict}

## Per-action decisions

| # | Timestamp | Tool | Decision | Reason | Args (sha256) |
|---|---|---|---|---|---|
${rows || "| – | – | – | – | – | – |"}

---
_Each action was evaluated against a policy before execution and recorded with an allow / deny /
review decision and a reason. Arguments are stored as a SHA-256 hash, not in the clear. The chain
hash links every entry to the one before it, so any later edit or deletion is detectable._
`;
}

export function buildEvidence(logPath: string): EvidencePack {
  const entries = readEntries(logPath);
  const integrity = verifyLog(logPath);
  const json: EvidenceJson = {
    generatedAt: new Date().toISOString(),
    total: entries.length,
    counts: tally(entries),
    integrity,
    entries,
  };
  return { markdown: renderMarkdown(json), json, integrity };
}
