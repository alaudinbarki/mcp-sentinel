import { test } from "node:test";
import assert from "node:assert/strict";
import { evaluate, type Policy, type Ctx, type Call } from "../src/policy.js";

function P(partial: Partial<Policy>): Policy {
  return { version: 1, default: "review", rules: [], ...partial };
}
function CTX(partial: Partial<Ctx> = {}): Ctx {
  return { now: Date.now(), killed: false, rate: new Map(), ...partial };
}

test("glob match + allow action", () => {
  const d = evaluate(
    P({ rules: [{ match: { tool: "read_*" }, action: "allow" }] }),
    { tool: "read_file", args: {} },
    CTX(),
  );
  assert.equal(d.decision, "allow");
  assert.equal(d.ruleIndex, 0);
});

test("deny carries the rule's reason", () => {
  const d = evaluate(
    P({ rules: [{ match: { tool: "delete_*" }, action: "deny", reason: "destructive" }] }),
    { tool: "delete_db", args: {} },
    CTX(),
  );
  assert.equal(d.decision, "deny");
  assert.equal(d.reason, "destructive");
});

test("arg condition gt matches, else falls through to default", () => {
  const pol = P({
    default: "allow",
    rules: [{ match: { tool: "send_payment", args: { amount: { gt: 100 } } }, action: "review" }],
  });
  assert.equal(evaluate(pol, { tool: "send_payment", args: { amount: 150 } }, CTX()).decision, "review");
  assert.equal(evaluate(pol, { tool: "send_payment", args: { amount: 50 } }, CTX()).decision, "allow");
});

test("arg condition eq and regex", () => {
  const pol = P({
    rules: [
      { match: { tool: "net_*", args: { host: { regex: "^internal\\." } } }, action: "allow" },
      { match: { tool: "flag", args: { mode: { eq: "danger" } } }, action: "deny" },
    ],
    default: "deny",
  });
  assert.equal(evaluate(pol, { tool: "net_get", args: { host: "internal.svc" } }, CTX()).decision, "allow");
  assert.equal(evaluate(pol, { tool: "net_get", args: { host: "evil.com" } }, CTX()).decision, "deny");
  assert.equal(evaluate(pol, { tool: "flag", args: { mode: "danger" } }, CTX()).decision, "deny");
});

test("default applies when no rule matches", () => {
  const d = evaluate(P({ default: "review", rules: [{ match: { tool: "x" }, action: "allow" }] }), { tool: "y", args: {} }, CTX());
  assert.equal(d.decision, "review");
  assert.equal(d.ruleIndex, null);
});

test("kill switch overrides every rule", () => {
  const d = evaluate(
    P({ default: "allow", rules: [{ match: { tool: "*" }, action: "allow" }] }),
    { tool: "anything", args: {} },
    CTX({ killed: true }),
  );
  assert.equal(d.decision, "deny");
  assert.equal(d.reason, "kill_switch");
});

test("rate limit: 3rd call within a minute is denied", () => {
  const pol = P({ default: "allow", rules: [{ match: { tool: "*" }, action: "allow" }], rateLimits: [{ tool: "*", maxPerMinute: 2 }] });
  const ctx = CTX();
  assert.equal(evaluate(pol, { tool: "t", args: {} }, ctx).decision, "allow");
  assert.equal(evaluate(pol, { tool: "t", args: {} }, ctx).decision, "allow");
  const third = evaluate(pol, { tool: "t", args: {} }, ctx);
  assert.equal(third.decision, "deny");
  assert.equal(third.reason, "rate_limit");
});

test("rate window prunes old timestamps", () => {
  const pol = P({ default: "allow", rules: [{ match: { tool: "*" }, action: "allow" }], rateLimits: [{ tool: "*", maxPerMinute: 1 }] });
  const ctx = CTX({ now: 1_000_000 });
  assert.equal(evaluate(pol, { tool: "t", args: {} }, ctx).decision, "allow");
  // 61s later the earlier timestamp is outside the 60s window
  ctx.now = 1_000_000 + 61_000;
  assert.equal(evaluate(pol, { tool: "t", args: {} }, ctx).decision, "allow");
});

test("malformed call is denied, never throws", () => {
  const pol = P({ default: "allow", rules: [{ match: { tool: "*" }, action: "allow" }] });
  assert.equal(evaluate(pol, { tool: "", args: {} }, CTX()).decision, "deny");
  const d = evaluate(pol, { tool: "ok", args: undefined as unknown as Record<string, unknown> } as Call, CTX());
  assert.equal(d.decision, "deny");
  assert.equal(d.reason, "malformed");
});
