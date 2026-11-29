/**
 * Pure policy engine. No I/O, no throwing on bad input — a malformed call is
 * denied, not crashed. This is the "should this tool call run?" decision that
 * MCP itself does not make.
 */

export type Decision3 = "allow" | "deny" | "review";

export interface ArgCond {
  eq?: unknown;
  gt?: number;
  lt?: number;
  regex?: string;
}

export interface Rule {
  match: { tool: string; args?: Record<string, ArgCond> };
  action: Decision3;
  reason?: string;
}

export interface RateLimit {
  tool: string;
  maxPerMinute: number;
}

export interface Policy {
  version: 1;
  default: Decision3;
  rules: Rule[];
  rateLimits?: RateLimit[];
}

export interface Call {
  tool: string;
  args: Record<string, unknown>;
}

export interface Ctx {
  now: number;
  killed: boolean;
  /** Per-rate-limit-pattern sliding window of call timestamps (ms). Mutated by evaluate. */
  rate: Map<string, number[]>;
}

export interface Decision {
  decision: Decision3;
  reason: string;
  ruleIndex: number | null;
}

const WINDOW_MS = 60_000;

/** Translate a glob with `*` wildcards into an anchored RegExp. Only `*` is special. */
function globToRegExp(glob: string): RegExp {
  const escaped = glob.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*");
  return new RegExp(`^${escaped}$`);
}

function matchesTool(pattern: string, tool: string): boolean {
  return globToRegExp(pattern).test(tool);
}

function argMatches(cond: ArgCond, value: unknown): boolean {
  if ("eq" in cond && cond.eq !== undefined && value !== cond.eq) return false;
  if (typeof cond.gt === "number" && !(typeof value === "number" && value > cond.gt)) return false;
  if (typeof cond.lt === "number" && !(typeof value === "number" && value < cond.lt)) return false;
  if (typeof cond.regex === "string" && !new RegExp(cond.regex).test(String(value))) return false;
  return true;
}

function ruleMatches(rule: Rule, call: Call): boolean {
  if (!matchesTool(rule.match.tool, call.tool)) return false;
  const args = rule.match.args;
  if (!args) return true;
  for (const [key, cond] of Object.entries(args)) {
    if (!argMatches(cond, call.args[key])) return false;
  }
  return true;
}

/** Returns true if, after recording `now`, the pattern's window exceeds its cap. */
function rateExceeded(ctx: Ctx, pattern: string, max: number): boolean {
  const cutoff = ctx.now - WINDOW_MS;
  const hits = (ctx.rate.get(pattern) ?? []).filter((t) => t > cutoff);
  if (hits.length >= max) {
    ctx.rate.set(pattern, hits); // keep pruned window, do not record the rejected call
    return true;
  }
  hits.push(ctx.now);
  ctx.rate.set(pattern, hits);
  return false;
}

/**
 * Evaluate a policy against a single tool call. Order: kill switch → malformed
 * guard → rate limits → first matching rule → default. Never throws.
 */
export function evaluate(policy: Policy, call: Call, ctx: Ctx): Decision {
  if (ctx.killed) return { decision: "deny", reason: "kill_switch", ruleIndex: null };

  const malformed =
    call === null ||
    typeof call !== "object" ||
    typeof call.tool !== "string" ||
    call.tool.length === 0 ||
    typeof call.args !== "object" ||
    call.args === null;
  if (malformed) return { decision: "deny", reason: "malformed", ruleIndex: null };

  for (const limit of policy.rateLimits ?? []) {
    if (matchesTool(limit.tool, call.tool) && rateExceeded(ctx, limit.tool, limit.maxPerMinute)) {
      return { decision: "deny", reason: "rate_limit", ruleIndex: null };
    }
  }

  for (let i = 0; i < policy.rules.length; i++) {
    const rule = policy.rules[i];
    if (ruleMatches(rule, call)) {
      return { decision: rule.action, reason: rule.reason ?? `rule ${i}`, ruleIndex: i };
    }
  }

  return { decision: policy.default, reason: "default", ruleIndex: null };
}
