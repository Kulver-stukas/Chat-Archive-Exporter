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


## Amendment 1 — .71 field and independent Windows QA review, 2026-12-17

**Scoped development acceptance, not closure of rev.12.14 or release qualification.**
Exact commit b76a82f: both push workflows completed successfully (v0.2 regression
49941301216; common Trash browser regression 49941301551). Reviewed the two
field reports, the Neon Task transcript and its seven-entry handoff ZIP.
ZIP CRC and all six listed SHA-256 checks passed (the manifest starts with a BOM).
Only sanitized findings are recorded here, not private account IDs, paths or raw logs.

| Gate | Reviewed result |
|---|---|
| S01 / C19a | PASS as reported on intentionally unpinned disposable ChatGPT fixture; retained granted access, distinct checkpoint_pin_missing, retained enrollment/queue. Earlier ChatGPT QA was BLOCKED (current pin, different fixture), not a conflicting failure. |
| S02 / C19b | PASS for active-unknown pause and absence of unverified portable write as reported by Neon; separate ChatGPT QA confirmed pause with Library enabled and reason for blocked Change/Disconnect. The exact combination (unknown Chat pin + independently enabled Library) was not established in that live fixture; retain automated and targeted parity gate. |
| S03 / C19c | PASS as reported for cancel, idle detach and rejection of empty same-name different root; supplied alternate-root listing has zero files but four empty guard directories. Record side effect; test read-only preflight before acquiring guard, then repeat authoritative verification under guard (no recursive cleanup). |
| S04 / C19d | PASS as reported: original root, explicit attestation, no auto-enable, original start/cutoff and queued work retained; controlled resume and committed control receipt. Supplied terminal receipt validates; supplied sync.json is the later S05 paused state, not the exact S04 readback bytes. Receipt/readback match at S04 is reported, not independently recomputed from that later file. Maintainer separately confirms Verify resolved the real working-Vault resume problem. Retained nonzero conflict/buffer and failure-path coverage remains synthetic unless independently observed. |
| S05 / C19e | PASS as reported for ChatGPT A→same-name B→A, preserved parked pin/queue and Claude connect/disconnect without peer adoption. Full reciprocal two-root/permission matrix is not established; retain prior C15 residuals. |
| S06 / C20a | PASS reported independent Windows execution of 40k+ scale/reload test; exact candidate CI also green. |
| S07 / C20b | PASS reported **live**, not merely automated: 312 loose receipts, independent cursors, stop/continue at 256, 309 committed/2 unresolved/1 invalid, coverage explicitly non-snapshot. Cross-page successor not used to terminalize a prepared receipt; invalid/ambiguous evidence retained. Synthetic additions removed only from disposable fixture. No full global history/uniqueness claim. |
| S08 / C20c | PASS reported nine regression suites; existing incomplete-scan gates and old-writer protection remain. |
| S09 / G06–G07 | PASS for reported four automated fixture/V2 suites. Not general durable v3 acceptance. |
| S10 / GEM-A4.14 | PASS storage subset only; full gate OPEN. 14.2 repeated occurrences/responsive-copy conflict; full cell/filter recomputation (14.1), layout-only equality and unsupported-rule comparison (14.3), complete variant directions and selection/rendering (14.5) remain. 14.4 tested bounded missing, corrupt, cycle, unknown rules and scope. Keep independent backend trial and real v3 lifecycle/migration gates. |
| S11 | PASS selected-text standalone CSD on both providers (associated thinking allowed when selected); Claude native metadata-only; ChatGPT new physical archive and Claude VERIFIED_CURRENT no-op. Neon reports successful controlled ChatGPT and Claude resume in disposable scope. Earlier ChatGPT QA pause/resume attempt did not resume; cause not established. Treat as targeted retry/UX observation, not a demonstrated universal resume failure or blanket PASS for every configuration. |

### Correction and follow-up priorities

- C19 working-Vault recovery: maintainer confirmed successful use of the new Verify
  action. No request to reproduce the fault or perform repair on the live archive.
  Optional post-recovery ChatGPT monitor diagnostic can corroborate current root,
  enabled policy, original enrollment, retained counts and completed cycles;
  no raw production journal/claims dump required.
- The ChatGPT QA widget observation (IDLE / monitoring enabled while Chat is
  paused and Library enabled) is consistent with the common status assembly in
  contracts/status.js: aggregate monitoring is the OR of independent controller
  flags; ui/worker-ui.js uses that aggregate for its general summary. The label is
  ambiguous, not evidence of stale scheduler policy by itself. Retain aggregate
  status but explicitly identify Chat paused/off and Library enabled; test both
  controllers in all four combinations, unavailable state, draft vs saved
  settings, and Resume rejection/reason. Use common UI/status/message catalog,
  not direct UI manipulation from an adapter or controller. Carry forward with
  common monitor/UI work; fix confirmed blocked valid resume if reproduced.
- Other non-blocking UX observations: ~1.5–2 s repaint delay after successful
  recovery; guard against duplicate activation and refresh the common model on
  completion; keep reason for disabled Change/Disconnect visible even with
  Vault actions collapsed. One stranded Library claim during test setup/reload
  was cleared through reviewed-lock UI, not manual deletion. Do not classify
  it as a normal safe reload pass; wait for terminal/idle state before reload.
- Neon reports 146/146 installed JavaScript syntax checks, 177/178 normalized
  file matches (CHANGELOG differs), and two stale unpacked paths:
  providers/chatgpt/background-inventory.js and providers/chatgpt/library-scan.js.
  Neither old path is tracked/imported as runtime code in the candidate (the
  existing lib/legacy-* modules are different, still loaded). Consistent with
  overlay installation leftovers; verify fresh package tree and remove obsolete
  files from a separately staged extension folder, never the Vault. Exact
  installed-byte parity is not established by the field report.
- Native Document QA-0037 remains as adjudicated in Amendment 1: Claude
  observed version/selection/portable outputs positive, live ChatGPT native
  N04/N06 still open, N07 reported archive observation without physical replay.
  Presence/type knowledge is not original-byte acquisition; #40/G05 remains.

### Tester capability and authority

Neon Task combined CDP, Desktop Commander Remote MCP, Windows native folder
picker/permission interaction, local PowerShell/Node/Python, repo suite execution,
physical filesystem verification and evidence packaging. Initially blocked on the
operator-only rule; the maintainer explicitly delegated whole native sequences
in the test environment, after which S01–S05 were executed. This qualifies that
tester/tool configuration for authorized disposable native flows, not every
agent or browser, and does not imply a universal/persistent grant. Removing
one test checkpoint pin was deliberate fixture fault injection, not an ordinary
user workflow. Future tasks explicitly name the disposable scope and allowed
fixture mutations, including specific local test keys if needed; prefer isolated
fixtures, preserve before-state and never reset unrelated browser storage.
Use the capability-aware handoff rule in QA-operator-and-destructive-scope.md.

Development may continue on isolated storage/backend and common contract work
without a new full QA-0036 campaign or a separate UX-only build. Keep milestone
and release gates, no live v3 migration, no schema/data rollout by implication.
