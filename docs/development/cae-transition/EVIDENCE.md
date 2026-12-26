# CAE · Evidence and limits

[Current work](STATUS.md) · [Inventory](INVENTORY.md) · [Decisions](DECISIONS.md) · [QA-0058 field protocol](QA-0058.md)

## B.1 · Current and Chats · 26 December 2026

**Implementation** c37410c9d7795cd1f8c43679fed4832b4fc9ed4e on A.4 at 7a7251a. Frozen .88 runtime 79b98a6. The B1 fixture records eight changed runtime files and one addition. Manifest, permissions, provider adapters, worker entry, queue formats, writer and output formatter are unchanged. The old .88 hash chain is checked through the new delta. Earlier source line numbers in the inventory still refer to 79b98a6.

**Mechanism.** ChatGPT `exportChats`, shared-shell `submitDownload` and snapshot `submit` for Current and selected chats call `CAEManualCommands.submit`. The caller takes a synchronous copy of the intent before provider or storage awaits. The controller checks scope and view generation after each step. Storage receives a verification and pin request only for saved input or Vault output. The view supplies the user-gesture function. A partial download keeps the selected projection. A full save ignores download filters and can carry the selected leaf. The worker owns the accepted job and terminal state. UI cancel and retry refer to the job ID. Snapshot retry maps to the existing resume command.

**One difference under a race.** In .88 the shared snapshot view checked its folder before dispatch, then the worker independently looked up the registration. Between those steps an alternate root could become the accepted target. Ordinary Current and selected saves now stage an original handle under a random temporary key. The worker checks physical identity after provider verification and binds the verified directory under its own job ID. The view releases the temporary key after dispatch settles. A missing or foreign handle prevents admission. This is a code-level finding with an injected regression test. No production incident is inferred. A hard exit before cleanup may leave an unused transient entry. No job resumes from such an entry. Existing callers without the intent remain under R03 and R12. Do not remove the durable pins.

### Controls and remaining checks

Rows refer to the [A.4 dispositions](dispositions.csv) and [source ledger](a3/evidence.csv). Names denote Node suites under tests unless otherwise stated. All named local controls passed. The last column remains **open**. No writer or recovery path was replaced.

| Group and earlier evidence | Existing control | B1 control or retained responsibility | QA-0058 |
|---|---|---|---|
| UI-01 · X1 | provider-navigation, rev121322-common-ui | Keep navigation intent and provider activation separate. All three packaged pages loaded the shared controller. | 01 real action and workspace switch |
| UI-03 · B4 S7 | worker-tab-recovery | Existing sender, tab and reinjection checks plus b1-manual-commands late account, tab, provider and epoch refusal | 01, 09 delayed replies |
| CUR-01 · X1 S6 | current-conversation, provider-current-ui | Preserve existing preview timer, lease and page disposal separately from accepted work | 02 live streaming and close |
| CUR-02 · S6 G1 C4 | manual-selection-jobs, manual-selection-output | b1-manual-commands freezes message IDs before awaits and rejects a changed branch. Worker still validates the capture. | 03 changed selection and file-only |
| CUR-03 · P1 X1 | manual-download, manual-user-canceled-save | Download admits without storage. Panel callback to worker restart keeps a single pending delivery until browser event. | 03–05 real handoff |
| CUR-04 · S6 B5 | current-vault-guard | Full path drops download filters. Existing partial overwrite guard stays. | 06 read back complete path and repeat |
| BAT-01 · C2 L2 S4 | selected-projects, rev105-local-export | Same eligibility function for both shells. Keep list and search views. Local evidence stays scoped, pending R11. | 04, 07 actual filters and unavailable copies |
| BAT-02 · P1 C4 | manual-selection-output, rev105-local-export | b1-manual-commands requires a bound read for mixed input. Claude download 30 admitted, 31 rejected. Two paired ZIPs below. | 04, 07, 10 real accounts |
| BAT-03 · B3 B4 | rev12124-writer-admission | Freeze selected order, ID and supplied revision. workspace-snapshot refuses a different physical folder and accepts the original. Worker retains per-item outcomes. | 08, 09 partial batch and retry |
| JOB-01 · B3 S7 | manual-recovery, manual-cancel-safety | b1-manual-commands routes retry by accepted job type. Existing checkpoints and provider/account checks survive restart. | 05, 08, 09 interruption after accept |
| ACC-01 · B4 B2 | common-vault-access | Gesture precedes asynchronous checks. Denial stops admission. Swapped handles fail. A detached download needs no grant. | 06, 07, 09 native grant and recovery |

### Results and reproduction

- GitHub Actions 51972069553 passed all 251 Node suites, syntax checks and package checks at c37410c. Development has 218 files and Store-format has 183. Each has 152 runtime references. Both ran in Chromium as unpacked MV3 extensions. The service worker and panel started. The packaged popup document, options and panel exercised both providers with synthetic ports. This checks the page script, not the toolbar gesture. The skipped .57-specific upgrade scenario is unrelated to .88.
- Browser workflow 51972069610 passed. The existing browser tests use fixture provider data and isolated storage. The physical Windows folder and live provider results remain unqualified.
- Local paired comparison called the actual ChatGPT and Claude batch UI functions from the .88 and B1 sources, with deterministic two-chat fixtures, the manual engine and offscreen ZIP formatter. No bound handle, root writes or live network. On each provider the two Markdown entries and export-report.json matched by path and SHA-256 across builds. Two prepared, zero failed per provider. Completeness remained unknown for both fixture chats. Browser status was download_pending. A separate simulated terminal event tested completion. Cross-provider negative control detected two changed entries. Same-file input was refused.
- Reproduce with `python3 tools/run_regression.py --timeout 240`, then the two package scripts and `python3 tools/verify_package.py --smoke development.zip store.zip` with Playwright Chromium installed. The local handoff includes the two-checkout probe. For native exports, `python3 tools/compare_manual_zip.py A.zip B.zip` checks case 04 without printing names or content. Examine semantic differences locally.

**Next.** #79 owns the live comparison. #53 and #52 own B2 policy and status. Keep the R03/R11 dependencies until C1 and verify typed publication, interruption recovery and original-folder identity under #26. No field PASS for #81 follows from B1.

## A.4 · Review and reproducibility

On 26 December 2026 [the verifier](verify-inventory.py) joined 37 groups, 16 dependency decisions, 503 HTML occurrences, 179 selector/family groups, 314 call expressions and 33 working registrations. The seven mirror groups request 38 placements of 21 distinct actions. A call can have several consumers. Nested expressions may share a location. This is a frozen source map, not a reachability count.

On .88, 150 JavaScript files yielded 38 distinct old message names in the compatibility dispatcher. Of these, 21 had no other literal occurrence, 16 appeared elsewhere only in the worker and one also occurred in popup.js. The latter was CAE_MANUAL_QUICK. Worker admission lists do not establish that a message is sent. Computed names, older clients, alarms and pending work need separate checks before removal. Preserve the independent offscreen Blob commands, activity and access observations.

The 48 selected suites passed locally with Node 24.24.0. These were the union of operation and retirement controls plus job, policy, access, configuration, capture and contract checks. The earlier 78 and 250 totals overlap. No new live provider, physical directory, browser or Drive acceptance is claimed. The checks in the proof columns remain required on replacement code.

Run `python3 docs/development/cae-transition/verify-inventory.py --tests --output out-a4` on a full A.4 checkout with Python 3.11+ and Node 24, using a new output path. The CSVs expand the expression-to-operation, action-to-service and compatibility lookups. Use `--tables` instead of `--tests` for an offline documentation copy. Run the A.3 verifier separately to reproduce P2 and P4. Do not refresh historical expected results to accommodate future code changes.

The two local package builders and tools/verify_package.py passed before and after consolidation. Each development ZIP had 217 entries. Each Store ZIP had 182. Both profiles resolved 151 runtime references per check. Comparing extracted entry bytes showed changes only to README.md and TODO_v0.2.md in the development ZIP and none in the Store ZIP. This comparison excludes ZIP timestamps. No hosted workflow, browser launch or release took place.

## A.3 addendum

[Comparison and reproduction](a3/README.md) · [Claims](a3/claims.csv) · [Source and case register](a3/evidence.csv). The 78-suite subset and both probes ran locally on .88. P2 shows the limits of section-based configuration equality. P4 distinguishes settled and complete uploads. Neither changes earlier field verdicts. QA-0055 is carried forward from the summary below. [S1–S6](a3/access.md) are pending scenarios.

## A.2 addendum

[Isolated experiments](a2/PROBES.md) cover one holder failure and temporary exclusion of popup.js. Keep the 245/250 intentional fault result separate from the clean reference. Five tests hit the same source digest guard. Browser lifetime and live disk evidence are still open.

## Reproduction at the baseline

Local copy of 0.2.2.88 (79b98a6), Node v24.24.0. On 26 December 2026, `python3 tools/run_regression.py` ran all 250 native suites. **250 passed, 0 failed, 0 timed out.** See [suite outcomes](native-results.csv). This is the reference run before documentation changes. No new live provider, Chrome, Edge or Drive run is claimed. Prior field results below are scoped to the indicated build. A suite name is an executable starting point for regression, not proof of browser behavior.

The [static control list](entry-points.csv) counts every button, input, select, textarea and anchor in the three HTML files, including inactive elements and repeated controls. It also includes literal control registrations in ui/tools-service.js. A loop can produce more than one rendered action. The [provider table](provider-capabilities.csv) records features from providers/chatgpt/capabilities.js and providers/claude/capabilities.js. Native document types and acquisition details are additional declarations outside the 23 feature keys per provider. Review the full declaration before asserting coverage.

## Evidence by decision

| Source or run | What was observed | Carry forward |
|---|---|---|
| Project Sources · Аудит репозитория (.46) | Direct UI bindings and mixed controller responsibilities were already the weak boundary relative to CSD | UI-01, MT-01. Recount dependencies on .88 before extraction |
| Project Sources · Продолжение разработки (17 Dec) | Common monitoring through Storage Contract and separation of logical CSD from storage profile | MON-02–05. Integrate through ordinary commands |
| Project Sources · Диагностика сбоя Vault and Анализ проблем Vault | Writer permission, resident handle and worker state can disagree. Claim ownership matters independently | ACC-02/03. Correlate observations, do not infer a cause from one check |
| Project Sources · План дальнейших работ and Отчет по оценке QA | Keep user-authored configuration distinct from Memory. Reuse scoped tests when fixes are narrow | CFG-01. Do not repeat unrelated live tests |
| Модель фонового архивирования (20 Dec) and #53 | Prior manual save, current archive state and permission to collect future objects have distinct meanings | CUR-04, MON-01. Preserve restricted subscriptions, never enable by discovery |
| Neon UI discussion and modular UI specification (25 Dec) | Backend substitution, readable structured status, compact lists, Library and Configuration | B covers control boundaries. Post-C covers new presentation |
| QA-0039 (.72), QA-0044 (.77) | Working Vault development had isolated tests. S01–S10 cover policy, scopes, filtering and configuration. S12 live storage-error retry was unavailable. S13 exercised collections | Keep experimental results separate from ordinary v2. Preserve recovery test gaps and projection fixtures |
| QA-0047 (.80) → QA-0048 (.81) | Live Drive sibling conflict was missed. Follow-up H01 passed Drive H1–H5. H6 UI coverage was partial | MT-03. Retain actual two-replica test and independent root checks |
| RES-0022A, RES-0023A/B/C, QA-0048 E01 → QA-0049 B01 | Image-only and structured content can be lost. Claude mutable artifact history needs version evidence. Claude mixed-file ZIP failed in .81 and passed with 16 resources in .82 | CUR-03/05, LIB-03. Compare content and bytes, not just a successful download |
| QA-0052 P08 (.85) → QA-0053 P08 and QA-0053A H2 (.86) | Edge lost permission. Follow-up observed held handles and a Chrome paused restart with retained access | ACC-02. Different environments and grant types preclude generalizing to every closure |
| QA-0053A → QA-0054 and RES-0030A | Root ownership, original continuity and edited Readable destination required separate checks | #75 #76 #77. Preserve prior evidence and separate projection work |
| QA-0054A (.87) → QA-0055 (.88) | Earlier tracked update failed. Chrome passed R1–R5 for both providers. ChatGPT confirmed newer detail at +1095 and +1371 ms. Claude recovered after transient 403s. Exclusion survived manual save | MON-04. Edge 10 untested. No separate unchanged scan or full-history discovery proof |
| QA-0056, RES-0032 and HUM-0014 | Current-only experiment tested its limited contract | Reuse component tests. No extrapolation to Files, batch or background |
| QA-0057, QA-0057A, RES-0033A and HUM-0015A | Rev.1 processed queues with the access tab still open. Closing every extension page lost temporary permission | Preserve queue/exclusion tests. A visible access tab is not the required unattended condition |
| QA-0057B A1, rev.2 | 2 PASS, 3 FAIL, 9 BLOCKED, 2 conditional NOT TESTED. B1 preserved 15/15 and 36/36 with zero pending. B2 failed after closure. B3 ChatGPT had no observed offscreen document or new write. Claude blocked | #81. No mass rerun on rev.2. Require an actual eligible change and independent readback on the integrated path |

## Two contrasting code paths

- In .88 the ordinary Chats destination offers ZIP or Vault. In experimental rev.2 the browser worker gates chats.download on a writable root and its Chats view also gates loading. That regression is visible in code. Keep an independent download test with no grant and no root.
- The .88 Working Vault section includes a separate tracked subscription. In rev.2 monitor.mjs only reattaches a running subscription on reconnect. access.mjs tolerates a failed offscreen check. B2 and B3 must be distinguished. No sample establishes whether creation failed, never started or ended before observation.

## Qualification for C

Use dedicated test fixtures. With all CAE views closed, modify eligible A and excluded B and create C. Observe the archive before opening a UI. Under a restricted policy C must remain absent. Under explicit full eligibility C must appear. Confirm A really changed and B did not. Repeat an unchanged cycle. Cover both providers, both browsers, two independent scopes, scoped pause, restart, refusal, reconnect, cooldown and interrupted publication. Then start from a clean root without v2 and compare a known provider inventory, eligible originals, versions exposed by the provider, configuration and links. Record every unresolved object. Drive replicas require separate physical evidence. Projection tests follow C.
