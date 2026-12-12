# QA-0024 — Dialogue coverage and status semantics (0.2.2.46)

Use exact rev.12.9 build, disposable Test Vault, existing ChatGPT/Claude test profiles. Follow QA-operator-and-destructive-scope.md. Do not alter working Vault or infer provider deletion from unavailable resources. Record build, provider/workspace, operation IDs, actual paths, hashes before/after and receipt counts by kind. Report PASS/FAIL/BLOCKED/NOT RUN separately.

| ID | Check | Acceptance |
|---|---|---|
| DC-01 | Claude Markdown artifact, CSV and PDF fixtures | All prompt/answer text matches UI; verified current chat up to date; missing native/original resource separately noted, not marked verified. |
| DC-02 | Repeat Save to Vault 10 times without changing partial fixture | Canonical path/hash unchanged after identical observations; no redundant chat/candidate/coverage-backup receipt. Distinguish legitimate job reports and resource/catalog activity. |
| DC-03 | Append two successive prompt/answer pairs with unavailable resources | Latest full dialogue advances; prior evidence retained or verified backup before replacement; no duplicate active chat. |
| DC-04 | Same-revision resource enrichment; optional thinking disappears in newer revision | Observed improvements retained. No silent loss of previous material. Unknown original not promoted. |
| DC-05 | Truncated/ambiguous branch, stale response, local edit preserve/replace, local restore, workspace change | No false complete dialogue or unguarded replacement. Existing protection and recovery intact. |
| DC-06 | Both providers current/changed/unknown/missing/edited chats; paused/active monitor, local conflicts, writer blocker, retry | Common display semantics; local conflicts not global ATT; actual blocker visible; warning retained in object/diagnostic report. |
| DC-07 | Repeated identical partial configuration/inventory | No redundant partial metadata snapshot; changed/ambiguous observation retained; count separately from reports. |
| DC-08 | Repeat QA-0023 real filesystem scale/interruption | Existing 1024/256 thresholds, exact bytes, integrity, no unique evidence loss. |

Synthetic native regression exercises both writer profiles through common observed storage, not full live ChatGPT route convergence or real provider resource availability. Legacy ChatGPT normalizer may report unknown dialogue coverage. Use RDC for hashes/counts and Chrome Testing MCP for UI. Provider cards are not verified original bytes. Job reports remain separately identified pending journal migration. No destructive production testing.
