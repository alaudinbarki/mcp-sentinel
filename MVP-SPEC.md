# MVP Spec — Agent Guardrail (MCP tool-call policy + audit)

_The concrete, buildable slice. Open-source (MIT). Codename: **sentinel**._

## Goal
A tiny, framework-agnostic MCP **proxy** that evaluates a policy on **every tool call** before it
runs — returning **allow / deny / review** with a reason — and writes a **tamper-evident per-action
log** that exports as an EU AI Act Article-14 "evidence-ready" pack.

## Why this slice
It's the smallest thing that proves the wedge (the "should this call run?" control plane MCP lacks),
ships as OSS for adoption, and produces the one artifact enterprises will later pay to manage.

## In scope (MVP)
1. **MCP proxy (stdio, one upstream server).** Sits between an MCP client (the agent/host) and one
   real MCP server launched as a child process; forwards JSON-RPC, intercepts `tools/call`.
2. **Policy engine (pure).** Evaluates a loaded policy against a call → `{decision, reason, ruleIndex}`.
3. **Policy file (YAML).** Hand-writable. Schema below.
4. **Decision log.** Append-only JSONL, hash-chained (tamper-evident). Every call logged.
5. **Kill switch.** A `KILL` file (or `SENTINEL_KILL=1`) → deny everything.
6. **Evidence export.** `export` command → a Markdown + JSON Article-14 pack with a chain-integrity verdict.
7. **CLI + README + MIT license + a scary demo** (block `delete_*`, block a large `send_payment`).

## Out of scope (fast-follow, NOT MVP)
Live human-approval UI/queue (MVP `review` = block + log as routed-to-review), HTTP/SSE transport,
multiple upstream servers, hosted dashboard/SSO/SaaS tier, prompt-injection detection, legal
certification (say **evidence-ready**, never "compliant").

## Policy schema (YAML, version 1)
```yaml
version: 1
default: review              # allow | deny | review  (applied when no rule matches)
rules:
  - match:
      tool: "read_*"         # glob on tool name (required)
      args:                  # optional; ALL must hold
        amount: { gt: 100 }  # ops: eq | gt | lt | regex
    action: allow            # allow | deny | review
    reason: "read-only"      # optional, recorded on the decision
rate_limits:                 # optional
  - tool: "*"
    max_per_minute: 60       # exceed → deny, reason "rate_limit"
```
First matching rule wins; else `default`. Kill switch overrides all → deny.

## Decision log entry (JSONL, one per call)
```
{ "ts": ISO8601, "tool": string, "argsHash": sha256hex, "decision": "allow|deny|review",
  "reason": string, "ruleIndex": int|null, "prevHash": hex, "hash": hex }
```
`hash = sha256(prevHash + canonicalJSON(entry without hash))`. First entry's `prevHash` = 64 zeros.
Args are hashed, not stored raw (privacy: the log proves *what was decided*, not secret payloads).

## MCP decision semantics
- **allow** → forward to upstream, return its result unchanged.
- **deny** → return an MCP error to the agent: `blocked by policy: <reason>` (do NOT forward).
- **review** → same as deny for MVP, but logged `decision:"review"` and error says `requires approval: <reason>`.

## Tech stack / constraints
- **TypeScript, Node ≥ 18**, ESM. Deps kept minimal: `@modelcontextprotocol/sdk`, `js-yaml`.
  Hashing via built-in `node:crypto`. Tests via built-in `node:test` (no test-framework dep).
- MIT license. One-line install. No network calls of its own. Framework-agnostic (anything speaking MCP).
- Honest copy only: "evidence-ready for Article 14", never "compliant/certified".

## Success (how we know MVP works)
`npx sentinel --policy demo.yaml -- <upstream mcp server cmd>` proxies real tool calls; a `delete_*`
call and an over-limit `send_payment` are blocked with reasons; the log is hash-chain intact;
`sentinel export` produces a readable evidence pack. Policy engine + log have unit tests that pass.
