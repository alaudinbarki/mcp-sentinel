/**
 * Append-only, hash-chained decision log — the Article-14 evidence artifact.
 * Each entry's hash covers the previous hash plus its own canonical content, so
 * editing or deleting any past entry breaks the chain from that point on.
 *
 * Args are hashed, never stored raw: the log proves WHAT was decided, not the
 * (possibly secret) payload that was decided on.
 */

import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import type { Decision3 } from "./policy.js";

export interface LogEntry {
  ts: string;
  tool: string;
  argsHash: string;
  decision: Decision3;
  reason: string;
  ruleIndex: number | null;
  prevHash: string;
  hash: string;
}

const ZERO_HASH = "0".repeat(64);

/** Deterministic JSON with recursively sorted object keys. */
function canonicalJSON(value: unknown): string {
  return JSON.stringify(sortKeys(value));
}

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value !== null && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      out[key] = sortKeys((value as Record<string, unknown>)[key]);
    }
    return out;
  }
  return value;
}

function sha256(input: string): string {
  return createHash("sha256").update(input).digest("hex");
}

export function argsHash(args: unknown): string {
  return sha256(canonicalJSON(args ?? {}));
}

function hashEntry(prevHash: string, body: Omit<LogEntry, "prevHash" | "hash">): string {
  return sha256(prevHash + canonicalJSON(body));
}

function readEntries(logPath: string): LogEntry[] {
  if (!existsSync(logPath)) return [];
  const text = readFileSync(logPath, "utf8").trim();
  if (text.length === 0) return [];
  return text.split("\n").map((line) => JSON.parse(line) as LogEntry);
}

/** Append one decision, linking it to the chain, and return the full written entry. */
export function appendDecision(logPath: string, body: Omit<LogEntry, "prevHash" | "hash">): LogEntry {
  const entries = readEntries(logPath);
  const prevHash = entries.length > 0 ? entries[entries.length - 1].hash : ZERO_HASH;
  const hash = hashEntry(prevHash, body);
  const entry: LogEntry = { ...body, prevHash, hash };
  appendFileSync(logPath, JSON.stringify(entry) + "\n");
  return entry;
}

/** Recompute the chain. Returns the first index whose link or hash is broken, else ok. */
export function verifyLog(logPath: string): { ok: boolean; brokenAt: number | null } {
  const entries = readEntries(logPath);
  let prevHash = ZERO_HASH;
  for (let i = 0; i < entries.length; i++) {
    const { prevHash: storedPrev, hash: storedHash, ...body } = entries[i];
    if (storedPrev !== prevHash) return { ok: false, brokenAt: i };
    if (hashEntry(storedPrev, body) !== storedHash) return { ok: false, brokenAt: i };
    prevHash = storedHash;
  }
  return { ok: true, brokenAt: null };
}

export { readEntries };
