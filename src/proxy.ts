/**
 * The gate. For one tool call: evaluate the policy, write the decision to the
 * tamper-evident log, then either forward to the upstream tool (allow) or return
 * an error to the agent (deny/review). This is the pure, testable core of the
 * MCP proxy; the stdio wiring lives in cli.ts.
 */

import { evaluate, type Call, type Ctx, type Policy } from "./policy.js";
import { appendDecision, argsHash } from "./log.js";

export interface ProxyDeps {
  policy: Policy;
  ctx: Ctx;
  logPath: string;
  forward: (call: Call) => Promise<unknown>;
}

export type ToolCallOutcome =
  | { ok: true; result: unknown }
  | { ok: false; error: string };

export async function handleToolCall(call: Call, deps: ProxyDeps): Promise<ToolCallOutcome> {
  const { policy, ctx, logPath, forward } = deps;

  const decision = evaluate(policy, call, ctx);

  appendDecision(logPath, {
    ts: new Date().toISOString(),
    tool: typeof call?.tool === "string" ? call.tool : "<malformed>",
    argsHash: argsHash(call?.args),
    decision: decision.decision,
    reason: decision.reason,
    ruleIndex: decision.ruleIndex,
  });

  if (decision.decision === "allow") {
    const result = await forward(call);
    return { ok: true, result };
  }

  if (decision.decision === "review") {
    return { ok: false, error: `requires approval: ${decision.reason}` };
  }

  // deny
  return { ok: false, error: `blocked by policy: ${decision.reason}` };
}
