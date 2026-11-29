# Agent Guardrail (sentinel) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** A framework-agnostic MCP proxy that evaluates a policy on every tool call (allow/deny/review + reason), logs each decision tamper-evidently, and exports an Article-14 evidence pack.

**Architecture:** A stdio MCP proxy wraps one upstream MCP server. On each `tools/call` it runs a pure policy engine, writes a hash-chained decision log, then forwards (allow) or returns an MCP error (deny/review). An `export` command turns the log into an evidence pack. Core logic (policy, log, evidence) is pure and unit-tested; the proxy is thin wiring.

**Tech Stack:** TypeScript, Node ≥18 (ESM); deps `@modelcontextprotocol/sdk`, `js-yaml`; `node:crypto`, `node:test` built-ins.

**Spec:** [`./MVP-SPEC.md`](./MVP-SPEC.md)

## Global Constraints
- Node ≥ 18, TypeScript, ESM. Dependencies limited to `@modelcontextprotocol/sdk` and `js-yaml`; tests use built-in `node:test`; hashing uses `node:crypto`. No other runtime deps.
- MIT license. The tool makes **no network calls of its own**.
- **Fail-closed:** a missing or invalid policy aborts startup; it never proxies with no rules.
- Decision log stores `argsHash` (sha256), never raw args.
- Honest copy only: "evidence-ready for EU AI Act Article 14" — never "compliant" or "certified".
- `hash = sha256(prevHash + canonicalJSON(entry-without-hash))`; first `prevHash` = 64 zeros.

## Review Focus
- **Malformed tool call** (missing name, non-object args): evaluate denies safely, never throws — Task 1.
- **Missing/invalid policy file**: startup aborts with a clear error (fail-closed) — Task 2.
- **Invalid regex in a policy rule**: rejected at load time, not at eval time — Task 2.
- **Kill switch active**: every call denied regardless of rules — Task 1.
- **Tampered log entry**: `verifyLog` reports the first broken index — Task 3.

---

### Task 1: Policy engine (pure)

**Files:**
- Create: `src/policy.ts`
- Test: `test/policy.test.ts`

**Interfaces:**
- Produces:
  - Types `Decision3 = "allow"|"deny"|"review"`; `ArgCond = {eq?:unknown; gt?:number; lt?:number; regex?:string}`; `Rule = {match:{tool:string; args?:Record<string,ArgCond>}; action:Decision3; reason?:string}`; `RateLimit = {tool:string; maxPerMinute:number}`; `Policy = {version:1; default:Decision3; rules:Rule[]; rateLimits?:RateLimit[]}`; `Call = {tool:string; args:Record<string,unknown>}`; `Ctx = {now:number; killed:boolean; rate:Map<string,number[]>}`; `Decision = {decision:Decision3; reason:string; ruleIndex:number|null}`.
  - `evaluate(policy: Policy, call: Call, ctx: Ctx): Decision`

- [x] **Step 1: Write failing tests** in `test/policy.test.ts`:
```ts
// glob match + action
evaluate(P({rules:[{match:{tool:"read_*"},action:"allow"}]}), {tool:"read_file",args:{}}, CTX())
  // => {decision:"allow", reason:any, ruleIndex:0}
// deny with reason
//   rule {match:{tool:"delete_*"},action:"deny",reason:"destructive"} + call delete_db => decision "deny", reason "destructive"
// arg condition gt
//   rule {match:{tool:"send_payment",args:{amount:{gt:100}}},action:"review"} + {amount:150} => "review"; + {amount:50} => falls through to default
// default when no rule matches => policy.default
// kill override: CTX({killed:true}) => decision "deny", reason "kill_switch" regardless of rules
// rate limit: rateLimits:[{tool:"*",maxPerMinute:2}] => 3rd call within 60s => "deny", reason "rate_limit"
// malformed call: {tool:"", args:undefined as any} => "deny", reason "malformed", never throws
// invalid regex is NOT handled here (load-time) — eval assumes compiled conditions
```
- [x] **Step 2: Run** `node --test test/policy.test.ts` → FAIL (evaluate not defined).
- [x] **Step 3: Implement `evaluate`** in `src/policy.ts`. First matching rule wins; kill → deny before rules; malformed call (no string tool or non-object args) → deny `malformed`; rate check mutates `ctx.rate` (prune timestamps older than 60000ms). Arg ops: eq (strict), gt/lt (numeric), regex (`new RegExp` test on String(value)).
- [x] **Step 4: Run** `node --test test/policy.test.ts` → PASS.
- [x] **Step 5: Commit** `feat: pure policy engine`.

### Task 2: Policy loader + validation

**Files:**
- Create: `src/policy-load.ts`
- Test: `test/policy-load.test.ts`

**Interfaces:**
- Consumes: `Policy`, types from Task 1.
- Produces: `loadPolicy(path: string): Policy` (throws `Error` with a clear message on invalid input).

- [x] **Step 1: Write failing tests**:
```ts
// valid YAML file loads into a Policy with rules
// default not in {allow,deny,review} => throws /default/
// a rule missing match.tool => throws /tool/
// version != 1 => throws /version/
// a rule with args.X.regex that is an invalid regex => throws /regex/   (fail at load, not eval)
// missing file => throws /not found|ENOENT/  (fail-closed)
```
- [x] **Step 2: Run** `node --test test/policy-load.test.ts` → FAIL.
- [x] **Step 3: Implement `loadPolicy`** in `src/policy-load.ts`: read file (throw if missing), `js-yaml` parse, validate shape against the Task 1 types, compile each `regex` with `new RegExp` inside try/catch (rethrow as a clear error). Return the typed `Policy`.
- [x] **Step 4: Run** → PASS.
- [x] **Step 5: Commit** `feat: policy loader with fail-closed validation`.

### Task 3: Tamper-evident decision log

**Files:**
- Create: `src/log.ts`
- Test: `test/log.test.ts`

**Interfaces:**
- Produces: type `LogEntry = {ts:string; tool:string; argsHash:string; decision:Decision3; reason:string; ruleIndex:number|null; prevHash:string; hash:string}`; `appendDecision(logPath:string, e:Omit<LogEntry,"prevHash"|"hash">): LogEntry`; `verifyLog(logPath:string): {ok:boolean; brokenAt:number|null}`; `argsHash(args:unknown):string`.

- [x] **Step 1: Write failing tests**:
```ts
// appendDecision links prevHash to previous entry's hash; first entry prevHash = "0".repeat(64)
// two appends => verifyLog => {ok:true, brokenAt:null}
// manually mutate the reason of entry 0 on disk => verifyLog => {ok:false, brokenAt:0}
// argsHash({a:1}) deterministic and == argsHash({a:1}); != argsHash({a:2})
```
- [x] **Step 2: Run** → FAIL.
- [x] **Step 3: Implement** in `src/log.ts`: `argsHash` = sha256 of canonical JSON (sorted keys). `appendDecision` reads last line for `prevHash`, computes `hash = sha256(prevHash + canonicalJSON(entryWithoutHash))`, appends JSONL. `verifyLog` recomputes the chain, returns first break.
- [x] **Step 4: Run** → PASS.
- [x] **Step 5: Commit** `feat: hash-chained decision log`.

### Task 4: Article-14 evidence export

**Files:**
- Create: `src/evidence.ts`
- Test: `test/evidence.test.ts`

**Interfaces:**
- Consumes: `LogEntry`, `verifyLog` (Task 3).
- Produces: `buildEvidence(logPath:string): {markdown:string; json:object; integrity:{ok:boolean; brokenAt:number|null}}`.

- [x] **Step 1: Write failing tests**:
```ts
// over a log with 2 allow + 1 deny => json.counts == {allow:2,deny:1,review:0}; markdown contains "Article 14" and each decision's reason
// integrity reflects verifyLog (ok:true on intact; ok:false on tampered)
```
- [x] **Step 2: Run** → FAIL.
- [x] **Step 3: Implement `buildEvidence`**: read all entries, tally decisions, render a Markdown pack (header naming "EU AI Act Article 14 — evidence-ready", a per-action table with ts/tool/decision/reason, and the integrity verdict). Return markdown + json + integrity.
- [x] **Step 4: Run** → PASS.
- [x] **Step 5: Commit** `feat: evidence-ready Article-14 export`.

### Task 5: MCP proxy + CLI

**Files:**
- Create: `src/proxy.ts`, `src/cli.ts`
- Test: `test/proxy.test.ts`

**Interfaces:**
- Consumes: `evaluate` (T1), `loadPolicy` (T2), `appendDecision` (T3), `buildEvidence` (T4).
- Produces: `handleToolCall(call:Call, deps:{policy:Policy; ctx:Ctx; logPath:string; forward:(c:Call)=>Promise<unknown>}): Promise<{ok:true; result:unknown} | {ok:false; error:string}>`; `main(argv:string[]): Promise<void>`.

- [x] **Step 1: Write failing tests** for `handleToolCall` (pure-ish, `forward` stubbed):
```ts
// allow => calls forward once, returns {ok:true,result}; a decision is logged
// deny => does NOT call forward, returns {ok:false,error:/blocked by policy: <reason>/}; logged decision "deny"
// review => does NOT call forward, error /requires approval/; logged "review"
// kill file present (ctx.killed true) => deny path
```
- [x] **Step 2: Run** `node --test test/proxy.test.ts` → FAIL.
- [x] **Step 3: Implement `handleToolCall`** in `src/proxy.ts` (evaluate → log → forward or error), then wire `main` in `src/cli.ts`: parse `--policy <file>` and `-- <upstream cmd...>`; `export [--log <file>]` subcommand prints evidence; detect kill via `SENTINEL_KILL` env or a `KILL` file; connect `@modelcontextprotocol/sdk` stdio server↔client, routing `tools/call` through `handleToolCall` with `forward` = upstream call. Fail-closed if `loadPolicy` throws.
- [x] **Step 4: Run** `node --test test/proxy.test.ts` → PASS.
- [x] **Step 5: Commit** `feat: MCP proxy + CLI wiring`.

### Task 6: Package, demo, docs, license

**Files:**
- Create: `package.json`, `README.md`, `LICENSE`, `demo.yaml`, `.gitignore`

**Interfaces:**
- Consumes: `src/cli.ts` as `bin`.

- [x] **Step 1:** Write `package.json` (name, `type:"module"`, `bin: {sentinel:"dist/cli.js"}` or a ts runner, `scripts.test:"node --test"`, deps, `engines.node>=18`), a `demo.yaml` (allow `read_*`, deny `delete_*`, review `send_payment` over 100, rate-limit 60/min), MIT `LICENSE`, `.gitignore` (node_modules, dist, *.log, KILL).
- [x] **Step 2:** Write `README.md`: one-paragraph pitch (the "MCP has no control plane" gap), one-line install/run, the scary demo (blocked `delete_db` + over-limit payment), `sentinel export`, and an **honest** "evidence-ready, not legal advice" note.
- [x] **Step 3: Run** `npm test` → all tasks' tests PASS.
- [x] **Step 4: Commit** `chore: package, demo, README, MIT license`.

---

## Self-review notes
- **Coverage:** every MVP-SPEC in-scope item maps to a task (proxy→T5, engine→T1, YAML→T2, log→T3, kill→T1/T5, export→T4, CLI/README/MIT/demo→T6). Out-of-scope items (live approval, HTTP, multi-server, SaaS) are intentionally absent.
- **Review Focus:** malformed call (T1), fail-closed policy (T2), invalid regex (T2), kill (T1), tamper (T3) each have a test above.
- **Proportion:** bodies are signatures + test assertions; implementers write the code.
