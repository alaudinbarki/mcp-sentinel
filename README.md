# sentinel — a per-tool-call guardrail for AI agents

> MCP and agent frameworks let an agent call any tool. There is no _"should this call
> run?"_ check before it does. **sentinel** is that check: a tiny, framework-agnostic MCP
> proxy that evaluates a policy on **every tool call** — **allow / deny / review**, with a
> reason — and writes a **tamper-evident per-action log** you can export as an EU AI Act
> Article-14 evidence pack.

- **Framework-agnostic** — works with any MCP server (filesystem, GitHub, payments, your own).
- **Fail-closed** — a missing or invalid policy aborts startup; it never proxies with no rules.
- **Tamper-evident** — each decision is hash-chained; any later edit or deletion is detectable.
- **Private** — arguments are stored as a SHA-256 hash, never in the clear.
- **No network of its own** — it only talks to the agent and the one upstream server it wraps.
- **MIT.** No account, no SaaS, no telemetry.

## Install

```bash
npm install -g mcp-sentinel      # or: npx mcp-sentinel ...
```

## Use

Put sentinel between your agent and any MCP server. Instead of pointing your agent at the
upstream server directly, point it at sentinel and pass the real server after `--`:

```bash
sentinel --policy policy.yaml --log decisions.jsonl \
  -- npx -y @modelcontextprotocol/server-filesystem /some/dir
```

Your agent connects to `sentinel` over stdio exactly as it would to any MCP server; sentinel
forwards `tools/list` transparently and gates every `tools/call`.

### The scary demo

With the bundled [`demo.yaml`](./demo.yaml) (allow `read_*`/`list_*`, **deny** `delete_*`,
**review** `send_payment` over 100, 60 calls/min cap), an agent that tries to misbehave gets
stopped and the attempt is recorded:

```
read_file(...)            => allowed, forwarded to the real server
delete_db(...)            => blocked by policy: destructive operation blocked by policy
send_payment(amount=500)  => requires approval: payment over limit needs human approval
send_payment(amount=5)    => allowed
```

### Kill switch

Deny **everything**, instantly, without editing the policy:

```bash
export SENTINEL_KILL=1      # or: touch KILL   (in the working directory)
```

### Export the evidence pack

```bash
sentinel export --log decisions.jsonl              # Markdown to stdout
sentinel export --log decisions.jsonl --json out.json
```

Produces a human-readable **Agent Oversight Evidence Pack** — per-action allow/deny/review
decisions with reasons, decision counts, and a **chain-integrity verdict**. `export` exits
non-zero if the log has been tampered with.

## Policy format (YAML, version 1)

```yaml
version: 1
default: review              # allow | deny | review — applied when no rule matches
rules:
  - match:
      tool: "read_*"         # glob on the tool name (required)
    action: allow
    reason: "read-only"
  - match:
      tool: "send_payment"
      args:                  # optional; ALL conditions must hold
        amount: { gt: 100 }  # ops: eq | gt | lt | regex
    action: review
    reason: "needs human approval"
rate_limits:                 # optional
  - tool: "*"
    max_per_minute: 60       # exceed → deny, reason "rate_limit"
```

First matching rule wins; otherwise `default`. The kill switch overrides everything.

## What this is, and is not

sentinel produces an **evidence-ready** per-action oversight record aimed at EU AI Act
Article 14 (human oversight of agent actions). **It is not legal advice and not a compliance
certification.** It is a control plane and an audit trail; whether your overall system is
compliant is a question for you and your counsel.

For the MVP, a `review` decision **blocks** the call and logs it as routed-to-review — there
is no live approval queue yet (that is the first fast-follow).

## Develop

```bash
npm install
npm test        # node:test, no framework — policy, loader, log, evidence, proxy
npm run build   # tsc → dist/
```

## Design docs

[`MVP-SPEC.md`](./MVP-SPEC.md) — the buildable MVP slice ·
[`PLAN.md`](./PLAN.md) — the task-by-task TDD implementation plan.

## License

MIT © 2026 Alauddin (Createch Agency)
