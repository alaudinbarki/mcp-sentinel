import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { handleToolCall } from "../src/proxy.js";
import type { Policy, Ctx } from "../src/policy.js";
import { verifyLog, readEntries } from "../src/log.js";

function logPath(): string {
  const dir = mkdtempSync(join(tmpdir(), "sentinel-proxy-"));
  return join(dir, "decisions.jsonl");
}
function CTX(partial: Partial<Ctx> = {}): Ctx {
  return { now: Date.now(), killed: false, rate: new Map(), ...partial };
}

const POLICY: Policy = {
  version: 1,
  default: "review",
  rules: [
    { match: { tool: "read_*" }, action: "allow", reason: "read-only" },
    { match: { tool: "delete_*" }, action: "deny", reason: "destructive" },
  ],
};

test("allow forwards once, returns the result, and logs the decision", async () => {
  const path = logPath();
  let forwarded = 0;
  const res = await handleToolCall(
    { tool: "read_file", args: { p: "/x" } },
    { policy: POLICY, ctx: CTX(), logPath: path, forward: async () => { forwarded++; return { contents: "hi" }; } },
  );
  assert.equal(forwarded, 1);
  assert.deepEqual(res, { ok: true, result: { contents: "hi" } });
  const entries = readEntries(path);
  assert.equal(entries.length, 1);
  assert.equal(entries[0].decision, "allow");
  assert.equal(entries[0].tool, "read_file");
});

test("deny does not forward, returns a blocked error, logs deny", async () => {
  const path = logPath();
  let forwarded = 0;
  const res = await handleToolCall(
    { tool: "delete_db", args: {} },
    { policy: POLICY, ctx: CTX(), logPath: path, forward: async () => { forwarded++; return {}; } },
  );
  assert.equal(forwarded, 0);
  assert.equal(res.ok, false);
  assert.match((res as { ok: false; error: string }).error, /blocked by policy: destructive/);
  assert.equal(readEntries(path)[0].decision, "deny");
});

test("review does not forward and says approval required", async () => {
  const path = logPath();
  let forwarded = 0;
  const res = await handleToolCall(
    { tool: "something_new", args: {} },
    { policy: POLICY, ctx: CTX(), logPath: path, forward: async () => { forwarded++; return {}; } },
  );
  assert.equal(forwarded, 0);
  assert.equal(res.ok, false);
  assert.match((res as { ok: false; error: string }).error, /requires approval/);
  assert.equal(readEntries(path)[0].decision, "review");
});

test("kill switch denies even an allow-matched call", async () => {
  const path = logPath();
  let forwarded = 0;
  const res = await handleToolCall(
    { tool: "read_file", args: {} },
    { policy: POLICY, ctx: CTX({ killed: true }), logPath: path, forward: async () => { forwarded++; return {}; } },
  );
  assert.equal(forwarded, 0);
  assert.equal(res.ok, false);
  assert.match((res as { ok: false; error: string }).error, /kill_switch/);
});

test("the log stays hash-chain intact across mixed decisions", async () => {
  const path = logPath();
  const deps = { policy: POLICY, ctx: CTX(), logPath: path, forward: async () => ({}) };
  await handleToolCall({ tool: "read_a", args: {} }, deps);
  await handleToolCall({ tool: "delete_a", args: {} }, deps);
  await handleToolCall({ tool: "mystery", args: {} }, deps);
  assert.deepEqual(verifyLog(path), { ok: true, brokenAt: null });
});
