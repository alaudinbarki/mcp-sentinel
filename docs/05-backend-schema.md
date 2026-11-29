# 05 — Backend Schema Doc

## 1. Data store
No database. One append-only JSONL file: the decision log (default `sentinel-decisions.jsonl`).

## 2. Entities
`LogEntry`: `{ ts, tool, argsHash, decision, reason, ruleIndex, prevHash, hash }` (one JSON object per line).
`Policy` (from YAML): `{ version:1, default, rules[], rateLimits? }`.

## 3. Relationships
Each entry's `prevHash` = previous entry's `hash`; first entry's `prevHash` = 64 zeros (a hash chain).

## 4. Tenancy, roles and authorization
Single local process; no multi-tenancy. The policy file is the authority.

## 5. Indexes and constraints
Append-only; integrity enforced by the chain (`verifyLog` recomputes it).

## 6. Retention and erasure
The operator owns the JSONL file; no automatic rotation (fast-follow).

## 7. Secrets at rest
Tool arguments are stored only as `argsHash` (sha256) — raw args never persisted. No keys handled.

## 8. API contracts
`hash = sha256(prevHash + canonicalJSON(entry-without-hash))`, keys sorted.

## 9. Hazards
A deleted/edited line breaks the chain (by design, detectable). Log is local plaintext metadata — protect the file.

## 10. Links
`02-technical-requirement.md`
