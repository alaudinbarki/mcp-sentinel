# 03 — App Flow Doc

## 1. Screen and route map
No GUI. Surfaces: the MCP stdio protocol (to agent + upstream) and two CLI verbs (proxy run, `export`).

## 2. Primary journeys
### Journey 1 — guard an agent
Agent connects to `sentinel` → `tools/list` forwarded from upstream → agent calls a tool → policy
evaluated → allow forwards to upstream and returns its result; deny/review returns an MCP error result
(`blocked by policy: <reason>` / `requires approval: <reason>`). Every call appended to the decision log.
### Journey 2 — produce evidence
`sentinel export --log <file>` → prints the Article-14 Markdown pack (+ optional JSON), exits 2 if the
chain is broken.

## 3. States every view must handle
allow / deny / review; policy-invalid (abort); upstream unavailable (startup fails); empty log (export ok).

## 4. Transitions
kill (SENTINEL_KILL/KILL) → deny everything regardless of rules.

## 5. Edge cases that were actually found
Malformed tool call (no name / non-object args) → deny `malformed`, never throws. Invalid regex in a
rule → rejected at load, not eval. Tampered log entry → `verifyLog` reports first broken index; export exits 2.

## 6. Authorization gates in the flow
The policy itself is the gate; `review` routes to (future) human approval — MVP blocks + logs it.

## 7. Links
`02-technical-requirement.md`, `01-product-requirement.md`
