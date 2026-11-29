# 02 — Technical Requirement Doc (TRD)

## 1. Stack (measured 2026-11-29)
TypeScript, Node ≥18 (ESM, `type: module`). Runtime deps: `@modelcontextprotocol/sdk` ^1.0 (installed
1.32.2), `js-yaml` ^4.1. Dev: `typescript` ^5.6, `tsx` ^4.19, `@types/node`, `@types/js-yaml`. Tests via
built-in `node:test` (run with tsx). Build via `tsc` → `dist/`. Hashing via built-in `node:crypto`.

## 2. Architecture
A stdio MCP server (faces the agent) wrapping one upstream MCP server launched as a child via
`StdioClientTransport`. `tools/list` is forwarded transparently; each `tools/call` runs the pure policy
engine → writes a hash-chained log entry → forwards (allow) or returns an MCP error result (deny/review).

## 3. Components and responsibilities
- `src/policy.ts` — pure `evaluate(policy, call, ctx)`: tool globs, arg conds (eq/gt/lt/regex), rate limits, kill switch.
- `src/policy-load.ts` — `loadPolicy(path)`: YAML → typed Policy, fail-closed validation (regex compiled at load).
- `src/log.ts` — `appendDecision`/`verifyLog`/`argsHash`: hash-chained JSONL.
- `src/evidence.ts` — `buildEvidence(logPath)`: Markdown + JSON Article-14 pack + integrity verdict.
- `src/proxy.ts` — `handleToolCall`: evaluate → log → forward/block.
- `src/cli.ts` — arg parsing, stdio wiring, `export` subcommand, kill detection.

## 4. Interfaces
CLI: `sentinel --policy <file> [--log <file>] -- <upstream cmd...>`; `sentinel export [--log <file>] [--json <out>]`.
Library exports: `evaluate`, `loadPolicy`, `appendDecision`, `verifyLog`, `buildEvidence`, `handleToolCall`.

## 5. Non-functional requirements
Fail-closed startup; no network calls of its own; args hashed (privacy); deterministic canonical-JSON hashing.

## 6. Integrations and external dependencies
Any MCP server (stdio). The MCP SDK for transport. No external services.

## 7. Configuration and kill switches
`--policy` YAML (version 1). Kill switch: `SENTINEL_KILL=1` env or a `KILL` file in cwd → deny all.

## 8. Environments, build and run
`npm install`; `npm test`; `npm run build` → `dist/`; `bin: sentinel → dist/cli.js`.

## 9. Links
`01-product-requirement.md`, `03-app-flow.md`, `05-backend-schema.md`
