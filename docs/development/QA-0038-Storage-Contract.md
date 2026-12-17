# QA-0038 — Storage Contract / checkpoint and journal scale
Candidate: 0.2.2.71 · rev.12.14 · 17 December 2026.
Status: planned field acceptance. Automated results are recorded separately.
Follow ordinary test-only account and disposable Vault rules. Do not test repair
against the maintainer's live AI_Vault. Never delete service files, locks, archive
bytes, browser storage or provider conversations. Never enable auto-compaction.
For native picker/permission operations, the operator owns the full gesture
sequence from the CAE confirmation through the OS/browser response; tester
resumes only after outcome. Do not fabricate native prompts.

## Targeted tests

| ID | Test | Required result |
|---|---|---|
| S01 / C19a | Open Settings with older unpinned, paused checkpoint; capture monitor/access report. Use a disposable reproducible pre-pin state, not production state. | Verified connected handle is independent of checkpoint identity. Missing pin reason distinct from permission/read failure; correct date/enrollment retained, recovery button appears only missing-pin + paused + verified context. |
| S02 / C19b | With saved active checkpoint and unknown identity, uncheck Background update; click Apply. | Draft off does not disable the checkbox; actual chat policy pauses, no unverified portable pause write. Library remains separately enabled if configured; UI says why Change/Disconnect is blocked. |
| S03 / C19c | Cancel verification, then try unrelated same-name root with different/no portable checkpoint. In each case check prior state. | No pin written, no queue/buffer reset, no false connected checkpoint, no archive payload changes. Idle disconnect allowed without manufacturing a pin; unproven resume remains blocked. |
| S04 / C19d | Restore the verified original disposable root. Operator confirms **Verify original checkpoint Vault** only if it is actually the original fixture root. | Matched registration/policy/date/seed under guard. Checkpoint identity current; not enabled. Counts, conflicts and original start/cutoff identical. Resume same policy explicitly; verify one controlled cycle, terminal receipt and exact readback. If portable evidence mismatches, mark BLOCKED (not failure of safety). |
| S05 / C19e | Change/Disconnect after both chat and Library monitoring and pinned jobs stop; reconnect same physical root and another same-name root on each provider as applicable. | No auto-adoption/replay from another root. Original pin/queue retained. No old UI state leaks. |
| S06 / C20a | Run automated scale test on synthetic 40k+ receipts; reopen/reload mid-review and repeat. | Bounded reads, durable progress, invalid evidence retained, late exact repair, changed roster indicated, no payload changed. |
| S07 / C20b | Export Writer transactions and run Reconcile verified receipts on a purpose-built disposable journal; record progress and counts. Stop then continue. | Diagnostic and repair cursors independent; progress not reset to first page until completed roster; clearly marked non-snapshot coverage. Only exact eligible receipts terminalized. No ambiguous deletion, no premature complete/healthy status. |
| S08 / C20c | Existing compaction/history regression and old-writer gate (automated); explicit guard collision and stale root checks. | No accidental compaction, no unauthorized mutations. Keep existing migration/Trash incomplete-scan behavior fail closed. |
| S09 / G06–G07 | Run registered typed storage fixture and unchanged V2 dialogue tests. | Scoped exact identity, CSD serialization, predecessor retention, missing and corrupt data, unknown required/optional semantics and bounded traversal distinguished. V2 does not claim typed fidelity. |
| S10 / GEM-A4.14 | Run fixture integrity and all 14.1–14.5 requirements in fixture README. Record each criterion separately. | Candidate automated storage subset supports admitted readback and independent owner/share both orders with restart, dependency edit and missing/corrupt/cyclic branches. Do not count fixture integrity as complete acceptance, UI/selection/renderer, responsive copies and remaining cases must remain OPEN until executed. |
| S11 | Existing ChatGPT/Claude .70 baseline: one selected-text-only CSD.JSON, native-document metadata-only where applicable, one normal export to approved disposable root, monitor pause/resume. | Correct unchanged behavior. Use already available permission and do not deliberately manufacture rate limits or OS prompts. |

Provide exact version, scope, root fixture label, operator vs tester steps,
status PASS/FAIL/BLOCKED/NOT RUN, before/after diagnostics, smallest discrepancy.
No full QA-0036 repeat; previous acceptance remains and residuals stay with
assigned milestones. Do not proceed to real v3 migration merely because the
candidate packages or native tests pass. Existing CSD and Vault v2 remain intact.
