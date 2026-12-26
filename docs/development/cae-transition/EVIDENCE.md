# Stage A · Evidence and limits

[Current work](STATUS.md) · [Inventory](INVENTORY.md) · [Decisions](DECISIONS.md)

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
