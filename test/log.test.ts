import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { appendDecision, verifyLog, argsHash } from "../src/log.js";

function logPath(): string {
  const dir = mkdtempSync(join(tmpdir(), "sentinel-log-"));
  return join(dir, "decisions.jsonl");
}

const ZERO = "0".repeat(64);

test("first entry links to the zero hash; second links to the first", () => {
  const path = logPath();
  const e1 = appendDecision(path, { ts: "2026-01-01T00:00:00Z", tool: "a", argsHash: argsHash({}), decision: "allow", reason: "r", ruleIndex: 0 });
  assert.equal(e1.prevHash, ZERO);
  const e2 = appendDecision(path, { ts: "2026-01-01T00:00:01Z", tool: "b", argsHash: argsHash({}), decision: "deny", reason: "r", ruleIndex: null });
  assert.equal(e2.prevHash, e1.hash);
});

test("an intact two-entry log verifies ok", () => {
  const path = logPath();
  appendDecision(path, { ts: "t1", tool: "a", argsHash: argsHash({ x: 1 }), decision: "allow", reason: "r", ruleIndex: 0 });
  appendDecision(path, { ts: "t2", tool: "b", argsHash: argsHash({ x: 2 }), decision: "deny", reason: "r", ruleIndex: null });
  assert.deepEqual(verifyLog(path), { ok: true, brokenAt: null });
});

test("tampering with entry 0 is caught at index 0", () => {
  const path = logPath();
  appendDecision(path, { ts: "t1", tool: "a", argsHash: argsHash({}), decision: "allow", reason: "ok", ruleIndex: 0 });
  appendDecision(path, { ts: "t2", tool: "b", argsHash: argsHash({}), decision: "deny", reason: "ok", ruleIndex: null });
  const lines = readFileSync(path, "utf8").trimEnd().split("\n");
  const first = JSON.parse(lines[0]);
  first.reason = "TAMPERED";
  lines[0] = JSON.stringify(first);
  writeFileSync(path, lines.join("\n") + "\n");
  assert.deepEqual(verifyLog(path), { ok: false, brokenAt: 0 });
});

test("argsHash is deterministic and key-order independent, but value-sensitive", () => {
  assert.equal(argsHash({ a: 1, b: 2 }), argsHash({ b: 2, a: 1 }));
  assert.notEqual(argsHash({ a: 1 }), argsHash({ a: 2 }));
});

test("verifyLog on a missing/empty log is ok", () => {
  const path = logPath();
  assert.deepEqual(verifyLog(path), { ok: true, brokenAt: null });
});
