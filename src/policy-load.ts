/**
 * Load and validate a YAML policy into a typed Policy. Fail-closed: any problem
 * (missing file, bad shape, uncompilable regex) throws with a clear message, so
 * the proxy never runs with no rules or half-valid rules.
 */

import { readFileSync } from "node:fs";
import yaml from "js-yaml";
import type { ArgCond, Decision3, Policy, Rule, RateLimit } from "./policy.js";

const DECISIONS: readonly Decision3[] = ["allow", "deny", "review"];

function isDecision(v: unknown): v is Decision3 {
  return typeof v === "string" && (DECISIONS as readonly string[]).includes(v);
}

function fail(msg: string): never {
  throw new Error(`invalid policy: ${msg}`);
}

function parseArgCond(key: string, raw: unknown): ArgCond {
  if (raw === null || typeof raw !== "object") fail(`args.${key} must be an object of conditions`);
  const o = raw as Record<string, unknown>;
  const cond: ArgCond = {};
  if ("eq" in o) cond.eq = o.eq;
  if ("gt" in o) {
    if (typeof o.gt !== "number") fail(`args.${key}.gt must be a number`);
    cond.gt = o.gt;
  }
  if ("lt" in o) {
    if (typeof o.lt !== "number") fail(`args.${key}.lt must be a number`);
    cond.lt = o.lt;
  }
  if ("regex" in o) {
    if (typeof o.regex !== "string") fail(`args.${key}.regex must be a string`);
    try {
      new RegExp(o.regex);
    } catch {
      fail(`args.${key}.regex is not a valid regex: ${o.regex}`);
    }
    cond.regex = o.regex;
  }
  return cond;
}

function parseRule(raw: unknown, i: number): Rule {
  if (raw === null || typeof raw !== "object") fail(`rule ${i} must be an object`);
  const o = raw as Record<string, unknown>;
  const match = o.match as Record<string, unknown> | undefined;
  if (!match || typeof match !== "object") fail(`rule ${i} is missing match.tool`);
  if (typeof match.tool !== "string" || match.tool.length === 0) fail(`rule ${i} is missing match.tool`);
  if (!isDecision(o.action)) fail(`rule ${i} has invalid action (allow|deny|review): ${String(o.action)}`);

  const rule: Rule = { match: { tool: match.tool }, action: o.action };
  if (match.args !== undefined) {
    if (match.args === null || typeof match.args !== "object") fail(`rule ${i} match.args must be an object`);
    const args: Record<string, ArgCond> = {};
    for (const [k, v] of Object.entries(match.args as Record<string, unknown>)) {
      args[k] = parseArgCond(k, v);
    }
    rule.match.args = args;
  }
  if (o.reason !== undefined) {
    if (typeof o.reason !== "string") fail(`rule ${i} reason must be a string`);
    rule.reason = o.reason;
  }
  return rule;
}

function parseRateLimit(raw: unknown, i: number): RateLimit {
  if (raw === null || typeof raw !== "object") fail(`rate_limits[${i}] must be an object`);
  const o = raw as Record<string, unknown>;
  if (typeof o.tool !== "string" || o.tool.length === 0) fail(`rate_limits[${i}] is missing tool`);
  const max = o.max_per_minute ?? o.maxPerMinute;
  if (typeof max !== "number" || max <= 0) fail(`rate_limits[${i}].max_per_minute must be a positive number`);
  return { tool: o.tool, maxPerMinute: max };
}

export function loadPolicy(path: string): Policy {
  let text: string;
  try {
    text = readFileSync(path, "utf8");
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "ENOENT") throw new Error(`invalid policy: file not found: ${path}`);
    throw new Error(`invalid policy: cannot read ${path}: ${(err as Error).message}`);
  }

  let doc: unknown;
  try {
    doc = yaml.load(text);
  } catch (err) {
    fail(`YAML parse error: ${(err as Error).message}`);
  }

  if (doc === null || typeof doc !== "object") fail("top level must be a mapping");
  const o = doc as Record<string, unknown>;

  if (o.version !== 1) fail(`version must be 1 (got ${String(o.version)})`);
  if (!isDecision(o.default)) fail(`default must be allow|deny|review (got ${String(o.default)})`);
  if (!Array.isArray(o.rules)) fail("rules must be a list");

  const rules = o.rules.map((r, i) => parseRule(r, i));

  const policy: Policy = { version: 1, default: o.default, rules };

  if (o.rate_limits !== undefined || o.rateLimits !== undefined) {
    const rawLimits = (o.rate_limits ?? o.rateLimits) as unknown;
    if (!Array.isArray(rawLimits)) fail("rate_limits must be a list");
    policy.rateLimits = rawLimits.map((r, i) => parseRateLimit(r, i));
  }

  return policy;
}
