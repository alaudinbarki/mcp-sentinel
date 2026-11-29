import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadPolicy } from "../src/policy-load.js";

function writePolicy(body: string): string {
  const dir = mkdtempSync(join(tmpdir(), "sentinel-pol-"));
  const path = join(dir, "policy.yaml");
  writeFileSync(path, body);
  return path;
}

test("valid YAML loads into a Policy with camelCased rate limits", () => {
  const path = writePolicy(`
version: 1
default: review
rules:
  - match:
      tool: "read_*"
    action: allow
    reason: read-only
  - match:
      tool: "send_payment"
      args:
        amount: { gt: 100 }
    action: review
rate_limits:
  - tool: "*"
    max_per_minute: 60
`);
  const pol = loadPolicy(path);
  assert.equal(pol.version, 1);
  assert.equal(pol.default, "review");
  assert.equal(pol.rules.length, 2);
  assert.equal(pol.rules[0].action, "allow");
  assert.equal(pol.rules[1].match.args?.amount.gt, 100);
  assert.equal(pol.rateLimits?.[0].tool, "*");
  assert.equal(pol.rateLimits?.[0].maxPerMinute, 60);
});

test("invalid default is rejected", () => {
  const path = writePolicy("version: 1\ndefault: maybe\nrules: []\n");
  assert.throws(() => loadPolicy(path), /default/);
});

test("rule missing match.tool is rejected", () => {
  const path = writePolicy("version: 1\ndefault: deny\nrules:\n  - action: allow\n");
  assert.throws(() => loadPolicy(path), /tool/);
});

test("version other than 1 is rejected", () => {
  const path = writePolicy("version: 2\ndefault: deny\nrules: []\n");
  assert.throws(() => loadPolicy(path), /version/);
});

test("invalid regex in a rule is rejected at load time", () => {
  const path = writePolicy(
    'version: 1\ndefault: deny\nrules:\n  - match:\n      tool: "x"\n      args:\n        h: { regex: "([" }\n    action: allow\n',
  );
  assert.throws(() => loadPolicy(path), /regex/);
});

test("missing file is rejected (fail-closed)", () => {
  assert.throws(() => loadPolicy("/no/such/policy.yaml"), /not found|ENOENT/);
});

test("invalid action in a rule is rejected", () => {
  const path = writePolicy('version: 1\ndefault: deny\nrules:\n  - match:\n      tool: "x"\n    action: nuke\n');
  assert.throws(() => loadPolicy(path), /action/);
});
