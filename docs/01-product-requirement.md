# 01 — Product Requirement Doc (PRD)

## 1. What this is
`mcp-sentinel` is a framework-agnostic MCP (Model Context Protocol) stdio proxy that evaluates a policy
on every tool call an AI agent makes — returning allow / deny / review with a reason — and writes a
tamper-evident per-action decision log that exports as an EU AI Act Article-14 "evidence-ready" pack.
Used by developers running MCP-based agents; the paid layer (hosted policy console + compliance
dashboard) is the eventual buyer, reached through free OSS adoption.

## 2. Who it is for (personas)
| Persona | Their job | What they need | Must never have to do |
|---|---|---|---|
| Agent developer | ships an MCP agent | a drop-in "should this call run?" gate | hand-roll per-tool guards |
| Security/compliance lead | prove agent oversight | a per-action audit artifact | trust an unlogged agent |

## 3. Problems it solves
- "MCP has no control plane to decide if a tool call should run before it runs" → the proxy gates each call.
- "I can't prove oversight of agent actions" → the hash-chained decision log + Article-14 export.

## 4. Goals and metrics
| Goal | Metric | Measured where | Value (2026-11-29) |
|---|---|---|---|
| Correct gating | unit tests pass | `npm test` | 30/30 |
| Verified end-to-end | blocks delete_db / over-limit payment | mock MCP upstream run | confirmed |

## 5. In scope / out of scope
| In scope | Out of scope (and why) |
|---|---|
| stdio MCP proxy, policy engine, decision log, Article-14 export | live human-approval queue — MVP `review` = block+log |
| one upstream server | HTTP/SSE transport, multiple servers — fast-follow |
| | hosted dashboard/SaaS — only after OSS traction |

## 6. Constraints and non-negotiables
- Fail-closed: a missing/invalid policy aborts startup; never proxy with no rules.
- Decision log stores `argsHash` (sha256), never raw args.
- Honest copy: "evidence-ready for Article 14", never "compliant"/"certified"; not legal advice.

## 7. Success and stop conditions
- Done when: an agent's `delete_*` and over-limit `send_payment` are blocked with reasons, the log is
  hash-chain intact, and `sentinel export` produces a readable evidence pack.
- Stop and ask before: adding network calls of its own, or claiming legal compliance.

## 8. Links
`02-technical-requirement.md`, `03-app-flow.md`, `06-implementation-plan.md`
