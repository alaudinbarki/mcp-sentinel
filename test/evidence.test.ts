import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { appendDecision, argsHash } from "../src/log.js";
import { buildEvidence } from "../src/evidence.js";

function seedLog(): string {
  const dir = mkdtempSync(join(tmpdir(), "sentinel-ev-"));
  const path = join(dir, "decisions.jsonl");
  appendDecision(path, { ts: "t1", tool: "read_file", argsHash: argsHash({}), decision: "allow", reason: "read-only", ruleIndex: 0 });
  appendDecision(path, { ts: "t2", tool: "read_dir", argsHash: argsHash({}), decision: "allow", reason: "read-only", ruleIndex: 0 });
  appendDecision(path, { ts: "t3", tool: "delete_db", argsHash: argsHash({}), decision: "deny", reason: "destructive", ruleIndex: 1 });
  return path;
}

test("counts tally by decision", () => {
  const pack = buildEvidence(seedLog());
  assert.deepEqual(pack.json.counts, { allow: 2, deny: 1, review: 0 });
  assert.equal(pack.json.total, 3);
});

test("markdown names Article 14 and includes each decision's reason", () => {
  const pack = buildEvidence(seedLog());
  assert.match(pack.markdown, /Article 14/);
  assert.match(pack.markdown, /destructive/);
  assert.match(pack.markdown, /read-only/);
  assert.match(pack.markdown, /evidence-ready/i);
});

test("integrity reflects verifyLog — ok on intact", () => {
  const pack = buildEvidence(seedLog());
  assert.deepEqual(pack.integrity, { ok: true, brokenAt: null });
  assert.match(pack.markdown, /intact|verified|ok/i);
});

test("integrity reports a break on a tampered log", () => {
  const path = seedLog();
  const lines = readFileSync(path, "utf8").trimEnd().split("\n");
  const e = JSON.parse(lines[1]);
  e.reason = "changed";
  lines[1] = JSON.stringify(e);
  writeFileSync(path, lines.join("\n") + "\n");
  const pack = buildEvidence(path);
  assert.equal(pack.integrity.ok, false);
  assert.equal(pack.integrity.brokenAt, 1);
  assert.match(pack.markdown, /BROKEN|tamper|broken/i);
});
