# QA-0023 — Hierarchical service journals (rev.12.8 / 0.2.2.45)

Use exact CI artifact after both workflows succeed. Follow QA-operator-and-destructive-scope.md. **Use disposable copies / dedicated Test Vaults only for compaction, simulated interruption and deliberate damage. Never alter a working Vault during destructive QA.** All other writers using the test root must be compatible or stopped. Do not clear unknown claims/indexes.

| ID | Test | Acceptance evidence |
|---|---|---|
| SJ-01 | Install in-place; normal Current/Chats, Library, metadata, background writes for both providers; repeat QA-0022A | Version, file/index hashes, no Writer receipt error |
| SJ-02 | Tools > Service journal maintenance: inspect, enable once, close UI | Scoped automatic alarm; no repeated confirmation, prompts, provider capture; pause/resume preserves continuation |
| SJ-03 | Disposable copy with ~38k representative old receipts, unresolved, indexed/referenced, latest, tied, malformed, foreign, lifecycle | Before/after counts; exact original bytes retained loose or in verified block; no lost evidence; actual eligibility and byte ceiling |
| SJ-04 | 256 old eligible notebooks (synthetic permitted) | Verify logical group, segment proofs and catalog; existing segments not rewritten |
| SJ-05 | Interrupt after checkpoint, block, catalog, source retirement at both levels | Resume same scope; no unique source removed before verified replacement; changed evidence preserved |
| SJ-06 | Permission loss, other scope, busy writer, changed index/catalog, old packs | Fail closed, no unrelated files removed; explicit repair preview reads history; do not apply unrelated repair |
| SJ-07 | Integrity with >30k service files, indexed payloads and incomplete discovery | Direct path size/hash verification, explicit discovery/history coverage; unobserved not missing |
| SJ-08 | Multiple enabled scopes, ongoing writes and recurring schedule | Fair bounded work, observed creation/retirement rates, memory and latency; no routine full-history read |

Collect before/after physical counts, actual hashes using RDC, operation IDs, version, scheduler/status and Integrity reports. Record PASS/FAIL/BLOCKED/NOT RUN. Synthetic eligibility does not predict all production receipts will compact. Full historical coverage is not established by loose-only diagnostics. QA-0022A and remaining Storage Port gate stay open.
