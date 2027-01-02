# CAE · Engineering backlog

2 January 2027 · D41 · UI-1 and RC-A in progress · QA-0076 deferred

- [x] UI1-RCA-01 · Shared read-only resource batch component, isolated EN/RU fixture, first A01–05 changes and independent audit brief. See docs/ui-ux/ui-1.md.
- [ ] UI1-RCA-02 · Qualify live status with both providers, replacement roots, window changes, worker sleep and lifecycle disconnect. Check old job ownership, diagnostic aliases and profile maintenance. Review Neon findings before retirement.


## D40 · Step 5 · UI and parallel RC track

[UI contract](docs/ui-ux/ui-0/README.md) · [RC inventory](docs/ui-ux/ui-0/rc.md) · [Exit checks](docs/ui-ux/ui-0/risks.csv). Supersedes the tentative UX-1/2/3 implementation order only.

- [x] UI-0 · Design baseline UX-1.3c, operation and lifecycle registries, controller dispositions. Static review only.
- [ ] UI-1 · Shared view models and localized components on fake ports. Test keyboard, 320 px, short Popup and long translations. First live read jobs.batchStatus on both providers.
- [ ] UI-2 · Monitor, access, task replay, uncertain delivery and staged discard. Verify interruption and two windows.
- [ ] UI-3 · Current, Chats, Files, Configuration. Include empty projects, resource placements, filters, complete selections and configuration history.
- [ ] UI-4 · Vault, Settings, Tools, Trash and page launchers. Test offline snapshot, explicit grants, archive copies and recovery. Preserve separate Developer gates.
- [ ] UI-5 · Popup and widget from the same model. No secondary job ownership. Check single-use navigation and reopen.
- [ ] UI-6 · Trace every old entry to a tested handler or retirement. Run both providers, same-ID restart, G-03/G-04, scale and restore checks. Remove outdated routes only after parity.
- [ ] RC-A · A01–05 · isolation and identity first. Prove old bindings cannot target another account.
- [ ] RC-B · A06–10 · provider contracts, complete selection and batch recovery before UI-3 acceptance.
- [ ] RC-C · A11–15, A19 · migrate controller by controller alongside UI-1–5. Resolve portable settings and local export reachability.
- [ ] RC-D · A16–18 · after parity separate historical fixtures. Audit test and Store builds, preserve read-only migration. Keep existing RC blockers open.


## RC blockers · complete selections and automatic attachment recovery

- [ ] **Complete user selections.** Remove fixed user-facing count and aggregate batch cutoffs for supported manual downloads, Working saves, Library, uploads and bulk actions. Accept a single complete selection, preserve identities and scope across paged discovery, bounded work units, restart and multipart output. Show total, completed, pending and explicit exceptions. Never silently trim input or require manual reselection to continue.
- [ ] **Automatic attachment catch-up.** Persist unresolved eligible originals after manual and scheduled Working capture. Retry without a new conversation revision or an open panel. Track identity, revision, policy, reason and retry state. Recheck account, permission, exclusions, Trash and scope before writing. Back off transient failures, surface blocked and permanently unavailable items, avoid duplicates and unrelated generation changes. Never silently expand explicit selection or launch unsolicited browser downloads.
- [ ] **RC sign-off requires both providers.** Test old boundaries and larger selections, an unchanged chat with more than ten originals and over 64 MiB total, access loss, restart, rate limiting, exclusion and deletion mid-retry. Verify hashes, output totals and no starvation. A partial, blocked or untested case cannot establish full acceptance. See [boundary matrix](docs/ui-ux/ah88-limits.md).

## RC blocker · LIB-01 / LIB-02 · Library and Project Sources

- [ ] Restore usable Library coverage before RC. One selection across automatic batches, large originals, durable Stop / Resume, explicit partial results and inventory JSON export. Preserve exclusions, identity and verified byte reuse.
- [ ] Qualify ChatGPT against rev.2 capability (up to 512 MiB per eligible original, 1 GiB logical batch, 15,000 input IDs). Qualify Claude on supported originals and explicit metadata-only refusals. Internal transfer chunks may be smaller.
- [ ] Verify manual and scheduled paths, large catalogs, chat upload leftovers and Readable file integrity using the [limits and acceptance matrix](docs/ui-ux/ah88-limits.md). No silent truncation or false deletion. Both LIB and TR gates require evidence before RC.

## RC blocker · TR-01 · ChatGPT and Claude · #19 #85

- [ ] Restore [provider deletion handling](docs/ui-ux/trash-lifecycle.md) for chats and files. Distinguish reliable evidence from incomplete inventory, permission loss, archived chats, account changes and remaining project links. Preserve evidence, hide pending items in ordinary views and withdraw current mirror output. Report delayed withdrawal.
- [ ] Keep local Working removal (exclude capture and projection) distinct from Readable removal (projection only). Support detached archive restore and explicit revision-checked permanent purge with shared-byte protection, restart recovery and an accurate cleanup report.
- [ ] Block RC until both providers have recorded positive and negative tests, including reappearance, interrupted operations, stale Review and mirror permission loss. Local QA-0080/81 alone cannot close this gate.

- [ ] Triage [rev.2 gaps](docs/ui-ux/rev2-v3-gaps.md) separately. Review portable preferences, maintenance equivalents and obsolete handlers.

## D39

[UI/UX register](docs/ui-ux/registry.md) · [Side Panel audit](docs/ui-ux/side-panel.md) · [Action matrix](docs/ui-ux/actions.csv) · [Discussion log](docs/ui-ux/discussions.md)

- [x] Step 5 design review. Map AH-88 and UX-1.1 by Side Panel action first. D39 supersedes the earlier review order. No runtime change.
- [ ] Agree panel context, shared rows, four capture/projection combinations and independent Working/Mirror evidence. Resolve #85 before reconnect implementation.
- [ ] Map non-developer tab workflows to their owning panel sections with instructions. Keep local snapshot and existing mirror management provider-independent. Retain opt-in Developer mode, choose layout.
- [ ] Derive frequent Popup shortcuts and widget observation from agreed panel actions. Qualify both providers and keep D38 release gates open.

## D38 · Step 4 closed as prototype · Step 5 active

[AH audit](docs/development/cae-transition/audit-ah88.md) · [UX audit and proposals](docs/development/cae-transition/ux-audit-ah88.md) · [34-command map](docs/development/cae-transition/ux-command-map.csv)
- [x] QA-0081 reviewed. 2 PASS, 0 FAIL, 4 BLOCKED, 3 NOT TESTED. No release decision.
- [x] UX-0 source audit. UI-01/02/03, ACC-01/02, RD-01/02, TR-01. No runtime changes.
- [ ] RC gates remain open under existing IDs. #85 reconnection, #81 access, D-01, R-01, Edge and scale. Keep M4 and deferred QA-0076 visible.


## AH-88 · D37 · #77 #47 #43

QA-0080 Chrome 159 · 8 PASS, 3 FAIL, 1 BLOCKED, 3 NOT TESTED. Autonomous updates verified with persistent grants. One-time setup, no separate permission workflow. AH1 off, AH2 local notification, AH3 progress, AH4 incremental Trash, AH5 resume, AH6 restart/upgrade, AH7 QA.
- [x] QA-0081 reviewed in D38. Blocked cases retained for RC.
- [ ] Before RC qualify portable reconciliation, remote deletion evidence, direct placements, scaling, real interruption and Edge.


## AG-88 · D36 · #77 #47 #43

QA-0079 partial (6 pass, 4 fail, 4 blocked, 3 untested). AG1 neutral Snapshot, AG2 independent grants and run evidence, AG3 offline Disable, AG4 scoped local Trash notification and remote audit, AG5 Trash/restore propagation, AG6 residual and conflict diagnostics, AG7 automated disk checks.
- [x] QA-0080 reviewed. See D37 for unresolved cases.
- [ ] Before RC qualify provider deletion evidence, existing target reconciliation, direct attachments, scale, interrupted writes and Edge. Keep retired backups private.

[Status](docs/development/cae-transition/STATUS.md) · [Roadmap](docs/development/0.2.2-architecture-completion-roadmap.md) · [Decisions](docs/development/cae-transition/DECISIONS.md) · [Version history and carried work](docs/development/cae-transition/HISTORY.md)

This file lists active work and explicit deferrals. Replace completed detail with a short result and its version in History. Keep the same filename for package consumers. A checked inventory item establishes review only.

## A · Inventory complete · #80

- [x] A.1 Freeze .88 at 79b98a6 and distinguish declarations from observations.
- [x] A.2 Map 37 operations, UI and worker dependencies. Identify popup packaging and holder coverage gaps.
- [x] A.3 Compare 46 declarations with scoped evidence. Keep P2 and P4 as regression controls.
- [x] A.4 Assign [dispositions](docs/development/cae-transition/dispositions.csv) and [retirement checks](docs/development/cae-transition/retirement.csv). Carry unresolved behavior below.

## B · Reviewed

- [x] [Exit review](docs/development/cae-transition/b-exit.csv) at 36d0928 covers all 34 assignments, three holds and 16 dependency decisions. Keep the [evidence and limits](docs/development/cae-transition/EVIDENCE.md) for QA-0058 through QA-0060A. Move outstanding behavior to the matching integrated checks. No blanket repeat on A–E.

## C · Ordinary commands and one CSD/v3 runtime

- [x] **C.1 · E–H** Durable path queue, original receipt checks, explicit file selection and acquisition, exclusions, scoped recovery and permission comparison. See [history](docs/development/cae-transition/HISTORY.md).
- [x] **C.1 · I-88** QA-0061A Claude P1–P5 passed. Temporary access behaved alike after deliberate closure. This resolves the manual comparison for this setup.
- [x] **C.1 · J-88** Share passive lookup, same-entry checks and explicit grant. Keep v3 recovery independent of the developer panel. Centralize folder setup in Settings and remove repeated Working Vault menus.
- [x] **C.1 · K-88 · #26 #78 #79** Switch both ordinary saves to v3. Combine path, eligible uploads and verified links in the durable job. Separate recovery by backend, remove temporary path buttons and retain independent ZIP.
- [x] **QA-0062 · K-88** Reviewed all 24 rows and 54 events. [Scope and findings](docs/development/cae-transition/EVIDENCE.md).
- [ ] **C.1 acceptance** Claude M05 restored all files through explicit re-save. Verify the original operation on O-88. ChatGPT K04/K07/K08 and K09–K12 still need evidence. No rerun of accepted cases. Keep R02/R03 open until old work and shared callers are reviewed.
- [x] **C.2 · L-88 · #53 #52 #81** Route chat Apply, pause, resume, activity and scheduled captures through one v3 subscription per account. Park old alarms. Checkpoint original bytes and verify placements. Share folder recovery with Current and Chats.
- [x] **QA-0063 first wave** 8 PASS, 1 FAIL, 15 NOT TESTED. L01–04 both providers. See Evidence for partial Claude file coverage.
- [x] **M-88 · #47 #53 #78** Add pre-create intent, bounded contention, reviewed release, verified direct links on path extension and partial configuration download.
- [x] **QA-0064 intake** 9 PASS, 1 FAIL, 2 BLOCKED, 12 NOT TESTED. See [evidence](docs/development/cae-transition/EVIDENCE.md). Claude M09 verified acquisition and filtering. Keep M05 identity, Edge M03–04, Claude M11, transient uncommitted payloads, workspace rebinding and old-profile coverage open.
- [x] **C.3 O-88 · #54 #78** Manual scoped originals, per-file catalog exclusions, immutable receipt for each inventory member, verified reuse of shared binary content.
- [x] **C.3 P-88 · #53 #54 #78 #81** Apply separate catalog subscription to a verified v3 folder. Restore a durable cursor, sample one workspace per wake, honor exclusions and cooldown. Keep the optional original pass off until explicitly enabled.
- [ ] **QA-0065** Final 12 PASS, 0 FAIL, 7 BLOCKED, 5 NOT TESTED. Direct project-only ChatGPT original verified. Claude project originals still need an eligible representation.
- [x] **Q-88 · #53 #54 #78** Separate the 10-file transfer cap from bulk exclusion, add an optional background allow-list and require a scope review before activation.
- [x] **R-88 · #53 #71 #78** Share catalog preview, confirmation and token handoff across ChatGPT and Claude. QA-0066A Q01 failed on Q-88. See the field evidence.
- [x] **QA-0066B** R01 and R00 confirmed on Edge. Preserve R02 and R03 as blocked.
- [x] **S-88 · #53 #71 #79** Mount common chat and catalog controls in both hosts. Keep portable restoration behind the same Apply and add ownership tests.
- [x] **QA-0067** Record 6 PASS, 0 FAIL, 1 BLOCKED, 2 NOT TESTED. Scope proven with the UI open. Recheck Claude Resume and retain unattended checks separately.
- [x] **T-88 · #47 #54 #78 #79** V3-only service views on profiles without a v2 destination. Introduce root-scoped logical Trash with verified move and restore for chats and linked catalog originals.
- [x] **QA-0068** T-88 passed 7 mandatory rows, no failures or blocks. T04 moves to V05.
- [x] **U-88 · #47 #71 #72 #79** Isolate worker and UI startup from prior bindings and migration. Filter manual recovery, controls and pruning. Ignore obsolete alarm deliveries. Retain previous data in place.
- [x] **V-88 · #71 #72 #79** Exclude the earlier registration, writer, index, migration and recovery modules from both packages. Verify the installed graph and typed publication.
- [x] **QA-0069** Record 10 PASS, 0 FAIL, 0 BLOCKED, 1 NOT TESTED. Preserve the E03 contention and E11–E13 baseline discrepancy. See D21.
- [x] **W-88 · #47 #53 #71 #79** Drop prior controls and cache readers from the packaged UI. Perform catalog admission before starting chat capture on joint enable. Use the current provider scope to bind the widget.
- [x] **QA-0070** All seven P0 passed. W04 unrun after permission returned to prompt. Keep #81 open.
- [x] **X-88** Shared manual scheduling, scoped controls, parked records, bounded reads, partial Stop, both installed hosts.
- [x] **QA-0071** X-88 passed 11 P0 including W → X retention. X06 and X07 not run.
- [x] **C.4 Y-88 · #79** Shared page contract, views, workspace commands, widget port and package guards.
- [x] **QA-0072 A–D** 17 P0 passed on Y. Preserve 12 unrun optional cases.
- [x] **C4-Z88 · D25** Restore saved Files and Configuration, typed chat evidence, status and control boundaries. Preserve release validator filenames without executable code.
- [x] **QA-0072E reviewed** Z 9 PASS, 1 FAIL, 3 unrun. [Audit](docs/development/cae-transition/audit-z88.md). Retain G-E01 as failed.
- [x] AA-88 [QA-0073](docs/development/cae-transition/EVIDENCE.md#qa0073) reviewed. D accepted within technical scope. G-01 remains open.
- [x] Step 1 · [AB field review](docs/development/cae-transition/EVIDENCE.md#qa0074). AC-88 connects the missing verification action. Technical D retained.
- [x] [QA-0075 and C/D audit](docs/development/cae-transition/audit-ac88.md) #9 #43 #71. G-01 and shutdown passed. Both autonomous writes observed.
- [ ] #81 Keep G/C-05 BLOCKED for independent alarm attribution. Avoid a repeat without additional instrumentation.
- [ ] Deferred by owner · [QA-0076](docs/development/cae-transition/QA-0076.md) on AC-88. Require original bytes on Claude and field-level settings evidence on both.
- [x] AD88-PREP #72 #79. Exclude former migration job construction and navigation from the packaged runtime. Preserve prior job isolation.
- [x] AD88-M1 · isolate historical wizard and import execution under tests/history, preserve working queue guards. Add [read-only inventory](docs/development/cae-transition/ad88-m1.md).
- [ ] #72 Validate external directory grants and representative legacy variants at a combined field checkpoint. Keep full previous-profile qualification open.
- [ ] Deferred step 2 · [Beta v3](docs/development/cae-transition/beta-v3-review.md) #53 #54 #78 #79. Freeze representative samples separately for both providers. Verify manual and unattended capture, readback, majority of files and settings, isolation, recovery and comparison with reference tools. No Store or upgrade prerequisite.
- [ ] **Service retirement** Obtain an uninterrupted before/after comparison on a previously used profile. Retest two accounts, interrupted Trash publication, competing writers and replica discrepancies. Older mixed ZIP recovery remains deferred.
- [ ] **C.3 follow-up** Verify typed status and saved-list coverage independently of the live list. Record unsupported operations and reconcile R01–R12 with field evidence before declaring Standalone complete.
- [ ] **C.2 exit** Qualify active and finishing conversations, concurrent edits, policy changes during capture, Retry and old checkpoints. Verify native conditions before retiring R04/R05. Reintegrate Project Sources checks with C.3 and verify the separate Library policy. Keep provider deletion handling outside chat capture.
- [x] **C.3 N-88 · #54 #78** Manual v3 resource inventory, explicit scope, provider placements and coverage, idempotent repeat and verified readback. QA-0063 final 13 PASS, 2 FAIL, 3 BLOCKED, 6 NOT TESTED.
- [ ] **C.3 inventory acceptance** Compare controlled catalogs with the provider, then qualify direct originals, aliases, byte verification, exclusion changes, large catalogs and durable scheduling. Keep the legacy jobs pinned.
- [ ] **C.3 · #54 #78** Project and Skill reconstruction, instructions, user personalization, schedules, Library aliases, late files, generated and mutable versions, partial batches and verified links. Exclude Memory.
- [ ] **C.3 · #26 #47** Cold rebuild from known inventory, local Trash and restore, writer claims, stale review, receipt repair, replica conflicts on two PCs, original-root verification.
- [ ] **Exit · #48 #71** Verify [R01–R12 and G01–G04](docs/development/cae-transition/retirement.csv) across startup, storage, stale alarms, accepted jobs, imports, dispatch, UI and packages. Require no v2 dependency, fallback or writes. Protect existing folders. No submission or release bump.

## Manual export · D22 · #71

[Contract and acceptance matrix](docs/specifications/manual-export.md) · [W-88 reproduction](docs/development/cae-transition/EVIDENCE.md#manual88). QA-0070 remains unchanged.

- [x] Reproduce disjoint download rejection after simulated restart on the W-88 controller. Separate this from the unclassified attachment failures.
- [ ] **P0 · #82 #38 #79** Retain X-88 P0 evidence in both shells. Measure latency by step, verify interruption and uncertain delivery across a real restart, and review combined staged quota. Keep the attachment failure cause open.
- [ ] **P1 · #83 #63 #65 #66** Add one read-only preflight, explicit offline entry, local verified reuse and direct download. Confirm unknown or ≥25 network originals. Park on ten successive qualified failures. Check partial and resumed reports.
- [ ] **P1 · #84 #78 #26** Transfer approved bytes into independent bounded storage before cleanup. Recheck authority and receipts through the shared writer. Prove idempotent recovery and scoped negative observations.
- [ ] **P1 · #53 #78** Test the existing chat interleaving under sustained arrivals. Extend catalog scheduling and item recovery where needed. Protect both fresh work and historical progress.
- [ ] **Conditional research · #69 #34** Measure transfer cost after local reuse. Require confidential routing, response integrity and a demonstrated benefit before considering signed fetch. No permission expansion.

## Deferred or conditional

- [x] Step 3 · [AD-88 M1–M3](docs/development/cae-transition/ad88-m3.md). Accepted under D34, QA-0077 9/9.
- [ ] M4 · Extend Claude, Edge, Drive, competing writes, upgrade and detached reader checks. Keep #57 research optional.
- [x] Step 4 · AH-88 functional prototype closed D38 #77. Editing #39 separate.
- [ ] Keep legacy recovery #56 #72 optional. Retain the evidence for non-recoverable data. Keep Gemini/Grok #59 isolated. Preserve open provider research #40 #55 #64–70, including writable Canvas, shared projects, generated outputs and model metadata. No automatic expansion of permissions or claims.
- [ ] Preserve older research and backlog entries in the [version index](docs/development/cae-transition/HISTORY.md). An old unchecked box needs current evidence and an owner before reactivation.

## AD88-M3S · 31 December 2026 · #72 #56 #71

D33 follows c53bf0d. Run QA-0077 on a copy of the M3R result, one voice chat and isolated M4 checks. Verify Claude and the mixed-root control. Qualify full provider pagination only with complete topology evidence. Binary voice retrieval remains unverified. Keep QA-0076 deferred and retain v2. Readable Vault follows migration qualification.

## D34 · AD88-close / AE88-R1–R5 · 31 December 2026

QA-0077 9/9. AD-88 M1–M3 accepted. #72 M4 outstanding before release — Edge, profile upgrade, parallel writers, two Drive replicas, extended Claude and detached reader. Retain v2. Track binary voice, pagination and deferred QA-0076 separately.

#77 AE-88 combines R1 existing collection audit, R2 local verification and indexes, R3 Markdown and offline HTML, R4 attachments, catalog and optional configuration, R5 repeat, interruption and edit safety. R6 QA-0078 on both providers precedes full UI redesign. Preserve #83 direct export.

## D35 · AF88-R1 · 31 December 2026

AE-88 closes as [static snapshot](docs/development/cae-transition/audit-ae88.md). AF1–AF7 implement a combined candidate. AF1 graph transition, AF2 independent Snapshot and provider-gated mirror, AF3 stable manifest, AF4 periodic local reconciliation, AF5 visibility, conflict detection and retirement, AF6 saved catalog and configuration, AF7 status and retries. Test [QA-0079](docs/development/cae-transition/QA-0079.md) before UX redesign. Open items include native worker lifecycle, concurrent roots, scaling, interrupted writes, WORKSPACE_CHANGED, attachment coverage and Edge. Projection policy implemented for categories and project IDs. Individual exceptions deferred to UX. See reconnection audit in ae88-readable.md. M4 and QA-0076 remain open.

## Readable projection policy · approved 31 December 2026 · #77

- [ ] Complete RC qualification of the implemented [independent projection policy](docs/development/cae-transition/readable-projection-policy.md): single dynamic target, Disabled/Full/Selective, scope/categories, local incremental reconciliation and lifecycle safety before 0.2.3 RC.
- [ ] Add individual exclusions during UI redesign; preserve offline snapshot and provider-tab configuration boundary.
- [ ] Contract supports independent target identity now; defer multiple targets to Editable Vault / Pro-tier.

## Existing Vault reconnection · approved 31 December 2026

- [x] Initial audit of [existing Vault reconnection and reconciliation](docs/development/cae-transition/existing-vault-reconciliation.md) recorded in ae88-readable.md.
- [ ] Qualify safe Working and Readable reconnection before 0.2.3 RC. Cover paused connection, read-only plan, revision and deletion retention, policy review, stale replicas and conflict-safe projection. Coordinate with M4 and AF-88/QA-0079.

- [ ] Finish Explorer and Obsidian checks after QA-0080 F-01 format PASS. Original AF-88 / QA-0079 evidence for [Readable filesystem usability and format fidelity](docs/development/cae-transition/qa0078-readable-file-fidelity.md). Source-to-output 11/11 byte equality, 3/11 wrong extensions; audit naming and active-format safety, qualify physical files and Markdown/HTML links.
