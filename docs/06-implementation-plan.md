# 06 — Implementation Plan

## 1. Phases
Built 2026-11-29 via TDD: (1) policy engine, (2) loader, (3) log, (4) evidence, (5) proxy+CLI, (6) package/demo/docs. All complete.

## 2. Remaining tasks
Live human-approval queue; HTTP/SSE transport; multiple upstream servers; hosted policy console + compliance dashboard (paid tier, after OSS traction).

## 3. Dependencies and sequencing
Paid tier depends on ≥50 real users + ≥3 teams asking for hosted compliance (see validation notes, kept privately).

## 4. Rollout and cutover
Published 2026-11-29 as a public MIT repo (github.com/alaudinbarki/mcp-sentinel). Distribution via Show HN / GitHub release planned.

## 5. Rollback
Library/CLI only; a bad release is reverted by npm/git. No stateful service to roll back.

## 6. Risks and mitigation
Microsoft's OSS toolkit could become default → stay neutral, framework-agnostic. Article-14 timing unsettled → say "evidence-ready", never "compliant".

## 7. Definition of done
30/30 tests, tsc clean, end-to-end verified against a mock MCP upstream, ship-check clean. Met.

## 8. Decision log (declined work)
Declined: a live approval queue in MVP (block+log instead); HTTP transport (stdio first); any "compliant/certified" claim (legally unsupportable).

## 9. Links
`01-product-requirement.md`, `02-technical-requirement.md`
