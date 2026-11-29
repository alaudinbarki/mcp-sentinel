# 04 — Design Brief Doc

## 1. Direction
CLI + MCP protocol only — no graphical UI. Output design is the evidence Markdown and concise stderr
decision lines (`[sentinel] allow|block  <tool>`). stdout is reserved for the MCP JSON-RPC channel.

## 2. Tokens — where they live
N/A (no visual design system). The "design" is the evidence-pack Markdown layout in `src/evidence.ts`.

## 3. Components
Evidence pack: header (names "EU AI Act Article 14 — evidence-ready"), totals, integrity verdict,
per-action table (ts / tool / decision / reason / args-sha256).

## 4. Layout
Markdown document + a GitHub-flavored table.

## 5. Accessibility (measured)
Plain text / Markdown; no color-only signalling in the artifact.

## 6. Copy voice
Honest and precise: "evidence-ready", never "compliant"; "not legal advice".

## 7. Known debt and where it should go
No live approval UI (the `review` state is block+log). A hosted policy console is the planned paid layer.

## 8. Links
`03-app-flow.md`, `01-product-requirement.md`
