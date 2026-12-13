# QA-0029 — field evidence review · 14 December 2026

Baseline: CAE 0.2.2.56 / rev.12.12.4, runtime commit `ef7098df8dcabc4f530f76b6d3aa9dddd2cf664b`. Operator supplied the tester conversation CSD with the final written QA report embedded in the assistant message sourceText. No separate QA Markdown or original Vault files, before/after witness bodies, complete logs or receipts supplied. The following records reported physical checks rather than independent verification of those Vault files. Do not copy account IDs, original paths or private logs.

**Disposition: MIXED.** QA28-OBS-01 (pre-witness rewrite) passes in the tested routes. QA29-OBS-01 (existing witnessed ChatGPT projection rewritten) remains a failed acceptance gate. Continue the common storage work without claiming full 12.12 or .56 release acceptance.

| Case | ChatGPT | Claude | Limits |
| --- | --- | --- | --- |
| W01 installed | PASS | PASS | Enabled .56, service worker, test workspace/Vault. No before-state for upgrade. |
| W02 | PASS, Current | PASS, Selected | Existing witness-free fixtures, 713 and 2060 bytes respectively, identical SHA-256, mtime and index archive time; no witness added. Close QA28-OBS-01 in these tested routes. |
| W03 | FAIL | PASS | ChatGPT QA27-X, 1958 bytes before/after, SHA-256 and mtime changed, committed manual_export; message count and prefix/dialogue hashes unchanged, semantic digest changed. Prior bytes not retained in evidence. Claude old v1 witness without comparison: skipped, exact file unchanged. |
| W04 | PASS, scoped | PASS, scoped | ChatGPT earlier background_update receipt documents 1874 -> 1415 bytes, four known pairs now present, Current retry skipped. Receipt predates this QA; its runtime version not established, so no .56 new-publication credit. Prior exact bytes unavailable. Claude existing 2863-byte Y with four reported pairs: Current/Selected skipped, no fresh update initiated. |
| W05 | PASS, scoped | PASS, scoped | New Z saved through Selected in each correct workspace, later attempts skipped. ChatGPT 1647 B, Claude 1899 B; reported index SHA matches and no duplicate file. This closes fresh Selected gap, not a two-chat batch or exactly-once job-admission proof. ChatGPT Z renamed to avoid duplicate title; two Claude job receipts observed, trigger attribution unresolved. |
| W06 | PENDING | PASS, bounded | ChatGPT queue 41, one buffer conflict; unchanged Z verified but backlog not drained. Claude 0 queued, one conflict; completed inventory cycle did not rewrite Z. No conflict clearance claimed. |
| W07 | NOT TESTED | NOT TESTED | No safe non-prefix predecessor fixture; no fault introduced. |
| W08 | NOT TESTED | N/A | Restored local-only ChatGPT 702-byte indexed fixture; UI reportedly displayed ZIP: saved Markdown only but no selectable checkbox/action. Investigate exact selection/destination/filter state; no ZIP produced. |

## QA29-OBS-01 — semantic change is not publication authority

Field evidence: X acquired a witness in .55. In .56 the tester saw 1958 -> 1958 bytes, different physical hash, new mtime and saved_at, same witness prefix and dialogue hashes, changed semantic digest. Existing full prior bytes/CSD absent. This establishes the reported no-op failure, but not exactly which semantic field changed or a proven loss of visible content.

Source review of .56:
- `lib/vault-v2-dialogue.js::evidenceFor` hashes messages/sections into prefix and the visible transcript into dialogue. Its witness does not contain the old full CSD. Equal prefix with unchanged counts is evidence about those components, not about all other semantic fields.
- `lib/structured-document.js::semanticHash` includes identity, source, title, placement, provider updated time, selection, completeness, capture, messages, sections and relations. A changed digest may reflect meaningful content, added service evidence or observation/metadata differences.
- `lib/archive-storage-port.js::noOp` cannot skip a witnessed prior merely on projection equality. With comparable but different semantic evidence, `archiveObserved` can permit publication on sameDialogue/priorContentPreserved even at equal provider time. Its orderProof currently treats either as sufficient evidence of order.
- Independently executed the actual .56 admission function against a typed mock port and stubbed record-validation boundary: verified prior, same revision/placement/dialogue, preserved prefix, comparable different semantic digest, positive coverage. Result saved; one commit invocation, zero predecessor-retention calls. This is a synthetic policy counterexample, not a physical V2 replay of X or a full validated CSD fixture.

Required correction before accepting verified status:
1. Separate content/revision evidence from observation/enrichment and physical projection evidence. Classify field-level differences from available admitted data; preserve historical hash semantics, no reinterpretation of old digests. If classification cannot be proved, report unresolved comparison rather than authorize replacement.
2. SameDialogue/prefix preservation alone must not establish order of a different semantic observation. A verified same-scope unchanged historical rendering may remain untouched; store new service evidence separately if appropriate. Do not suppress genuine graph/resource/metadata differences based on Markdown.
3. Prove positive ordering or explicitly admitted enrichment before replacing; preserve previous evidence where required, retain stale/local-edit/coverage/lifecycle guards and fail closed on missing retention.
4. Add real guarded backend regressions for metadata/observation-only change, normalizer label, changed admitted relations with same body, differing selected branch, positive enrichment and non-prefix update. Exercise prepared/observed/online paths and both providers. Obtain paired sanitized before/after witness fields (including comparison.content/normalizer and provider updated time) and full admitted CSD where available, without modifying X to recreate its old bytes. Field retest must use a verified witnessed prior; not merely a repeated already-rewritten file.

## Other carried evidence

- W08: the current panel's chatProjection adds the local ZIP label only when chatDelivery is local and derives selectable from the same delivery. Missing checkbox despite label needs an exact simultaneous UI snapshot, including Markdown/Download versus Vault, selection and eligibility. Do not infer a confirmed renderer bug from the report alone. Keep backend exact-byte qualification and common UI source selection separate.
- Outstanding: actual same-profile upgrade, pending-job restart, live non-prefix retention and local ZIP; ChatGPT monitor conflict/backlog; Claude conflict and unexplained modified local file; no-prior-Vault download. No operator cleanup or destructive tests authorized by this review.
- Both .56 GitHub workflows completed successfully (49166492220 regression, 49166492204 Common Trash browser). This does not override W03 FAIL.
- Keep independent RES-0009 research separate. No runtime changes, no release promotion.


## Continuation (2026-12-14)
Repeated ChatGPT monitoring warning `Cannot read properties of undefined (reading 'project'); task chat deferred` after MCP restart, 41 queued, 1 buffer conflict. W06 pending. Claude bounded sample 32/36 verified, zero modified in latest sample, 38 indexed, 0 queued, 1 conflict; no full integrity claim. W07 not tested; W08 restored local 702-byte file not selectable. QA-0030 carries these cases. .57 repairs the background observation reference; live attribution and queue progress still require testing.
