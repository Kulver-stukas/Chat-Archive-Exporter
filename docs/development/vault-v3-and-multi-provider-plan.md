# CAE delivery plan through 0.3.2

## Current decision · 25 December 2026

Follow the [Standalone release sequence](0.2.2-architecture-completion-roadmap.md). The 1.2.2.84–90 branch is the new development line. Retain .88 as integration reference. Later provider experiments and editable projections stay outside RC. Earlier numbering below is historical.

## 0.2.2.87 · rev.12.24 · Workspace ownership and attachment continuity

QA-0053A on .86 (16 pass, 3 fail, 1 partial, 3 not tested) keeps #71 on hold. Edge Claude transport and monitor controls progressed. H4 accepted another workspace's root, without proof of data disclosure. B2 lost current links after a new generation. B3 reported replacement of an edited index on disk despite simulated refusal.

- #75 Bind each new experimental root to one provider and workspace. The marker digest is an accidental-misrouting check, not authentication. Refuse unregistered roots in the extension. Keep .86 originals for offline inspection, with no automatic adoption or migration.
- #76 Project unambiguous, verified historical uploads, extracted text and versioned Frames onto unchanged current message variants. Require the same conversation, provider resource and representation. Preserve historical receipts, skip unstable outputs, and share resolution between the collection and the offline reader. Explicit capture may publish a new placement without downloading the bytes.
- #77 Check the exact index header and SHA-256 over raw body bytes before output, compare the index again before publication. RES-0030A isolates .86 destination selection. The original live cause remains open.

- [ ] QA-0054 / RES-0031 verify both providers after manual and monitored updates before requesting files again. Exercise cold reads, negative controls, panel transport, exclusion, pause and restart.
- [ ] HUM-0013 verify wrong workspace, wrong provider, stale grant and replica on disposable roots. Prove refusal and unchanged files. Record missing environments explicitly.
- [ ] #71 Review evidence before 1.2.2.84 Standalone (fresh v3 only, no migration). Keep v2 available separately in .87. No Store submission or Gemini/Grok scope expansion.

## 0.2.2.86 · rev.12.23 · Vault connectivity and monitored capture

QA-0052 on .85 recorded 10 pass, 5 partial, 5 failed and 24 untested. Edge verified 11 Claude placements over 7 bodies and two ChatGPT uploads without changing conversation revisions. Configuration and offline output passed there. Hidden Chats controls, blocked Claude injection and an uncommitted ChatGPT background update prevent Standalone. The specific live pin and selection mismatches remain unconfirmed.

- [x] #74 Move selected capture to allSection, test real layout and CSS, bound bridge recovery and UI waits. Compare pins field by field and verify the directory. Scope resident handles to enabled monitors. Rescan unmaterialized selection mismatches, protect staged checkpoints.
- [ ] #73 QA-0053 and RES-0030 on Chrome and Edge, ChatGPT and Claude. Require Current, Chats, independent file verification, Configuration, Readable, actual background revision and exclusion. Recheck delayed replies and closing the panel. Carry forward Claude Frame and #72 v2 evidence.
- [ ] HUM-0012. Require restart, refusal, recovery and no writes to replacement roots. Verify isolated Drive before production sync and repair on disposable copies before public release.
- [ ] #71 Only then evaluate 1.2.2.84 Standalone with v3 only, fresh folders, no migration. Keep v2 in .86. Gemini/Grok remain separate manual experiments. No Store submission here.

## 0.2.2.85 · rev.12.22 · Vault access and batch recovery

This supersedes the direct .84 to Standalone transition. QA-0051 recorded 8 pass, 2 partial, 2 failed, 7 blocked and 25 untested. The missing-configuration preflight wrote zero files. Browser confirmation suppression blocked selected capture, direct configuration and monitoring. Claude wrote ten placements and six blobs with zero reported gaps, but the panel did not settle. The exact stalled stage remains unknown.

- [x] #73 Shared HTML confirmations, explicit folder reuse scoped by provider and workspace, pinned marker checks, batch progress and independent cleanup. Keep browser-owned permissions and allow cancellation.
- [ ] QA-0052 / RES-0029 / HUM-0011. Verify live P03, P04, P06 and P08 on both providers, restart, permission denial and restoration. Test isolated Drive before enabling synchronized production use.
- [ ] #71 Keep 1.2.2.84 Standalone after patch qualification. No v2 removal, migration or Store release in 0.2.2.85.
- [ ] #72 Preserve v2 evidence. RES-0028 R5 identified a size and digest mismatch. Reconcile excludes local restores before assigning positions. Confirm the second unverified row by scoped key and header, without weakening integrity checks.


## 0.2.2.84 · rev.12.21 · Explicit Working Vault v3 integration

QA-0050A on .83 recorded 13 pass, 2 partial, 1 failed first attempt, 10 untested. Four fresh roots and four cross-browser opens succeeded after retry. The first failed attempt never reached the picker. The stale Tools error was visible, causality remains unproven. Real permission denial, two-PC Drive and live Frame carry remain open.

- Separate v3 sections in the panel use the same Worker commands. Legacy destinations and subscriptions remain independent. No silent conversion, dual write or fallback. Baseline branch baseline/v0.2.2.83-before-v3.
- Selected paths use per-conversation verified receipts. Rerun interrupted batches explicitly. Files are message-bound. Configuration can be collected directly from the provider. Check the configuration prerequisite before writing collection files.
- A separate polling subscription updates tracked chats only. It keeps a pinned root, independent alarms and checkpoints. Pause before changing profiles. Existing v2 monitoring is not stopped automatically.
- [ ] QA-0051, RES-0028, HUM-0010. Qualify tracked updates, exclusions, startup, configuration parity, permission recovery and Drive divergence before promoting #71. Full library ingestion, migration and removal of compatibility UI are outside this build.
- [ ] #72 Resolve two unverified Claude v2 sources and confirm the single verified missing copy. Do not relax verification.


## 24 December 2026 · Standalone qualification sequence

This schedule supersedes all earlier version targets below. Keep the existing development history. No Store publication before acceptance.

| Build | Scope and exit criteria |
| --- | --- |
| 0.2.2.83 | #62 #63 #66. Scoped verified byte reuse, immutable placements, explicit category backfill, version evidence, inline Readable links and missing markers. #56 Separate Tools source and preview state. Ordinary writes remain v2. |
| 0.2.2.84 | Integrate Current, Chats, Files, background, Configuration, recovery and status with v3. Extract common writer, locks and permissions. Remove indexed_v2 dependency for new captures. Preserve a baseline branch. |
| 1.2.2.84 | #71 Standalone branch, fresh v3 only. Physically exclude v2 code, fallback, migration, dual indexes and duplicate developer operations. CI must verify import graph and ZIP. Refuse existing v2 without writes. |
| 1.2.2.85 | #72 After Standalone acceptance promote this branch. Integrate only reviewed read-only legacy import into a separate root. Test rollback and interrupted upgrades. No full merge from legacy. |
| 1.2.2.86 | Separate visual review, UI cleanup and full acceptance. |
| 1.2.3.00 RC | manifest version 1.2.3.0, display via version_name. ChatGPT, Claude, Working Vault v3 and read-only Readable Vault. Gemini and Grok outside Store. |

If a second standalone build is needed use the next increasing 1.2.2.x number and shift remaining test builds. Never downgrade after the major version change. Prior 0.3.x functional sequence remains Gemini/Grok, wider uploads coverage, then Editable Vault. Future numeric versions must exceed the released version.

Standalone gates include fresh install and an upgraded profile with no legacy attachment, disconnected manual exports, foreground and background capture, exclusions, late files, Trash, cold index rebuild without IndexedDB or extension state, permissions, cancellation, restarts, account changes and live Drive conflicts. Test both browsers and providers.

## Historical · 23 December 2026 · RES-0023–0025 decisions after .81

Planning only. .82.1–.82.7 are internal stages of one future build. UI changes remain limited to legacy correctness. RC gates include no lost visible turn and no unproven historical substitution.

This schedule supersedes previous .82 UI and trial-provider proposals. See [evidence and scope](../research/RES-0022/results-A-D.md) and [resource contract](../specifications/working-vault-v3-resources.md).

| Stage | Required outcome |
| --- | --- |
| Research | [Evidence review](../research/RES-0023-0025-decisions.md) including A.1, CPD, Carry and Modus. Canvas edits/reuse and C1-GPT-20 remain open. |
| .82.1 | #64 Preserve image-only turns with typed markers through normalization and rendering. Keep all 33 A.1 service pointers excluded. |
| .82.2 | #65 DEF-F-02 and #62 DEF-F-01. Enforce verified scope, namespaces and order-independent ambiguity across catalog and cache boundaries. #69 Verify sender, destination and credential boundaries. |
| .82.3 | #61. Qualify interrupted payload and receipt recovery without unsafe automatic repair. Test locks, interrupted promotion, read-back and Drive siblings. |
| .82.4 | #55. Capture ChatGPT DIL v2 and SVG evidence before fallback. Preserve unknown-object markers. |
| .82.5 | #67 Claude project and message originals, #68 inventory, #29 generated outputs, #40 #66 Frame catalog and exact revision evidence. Check manual and Vault parity. |
| .82.6 | #60 #56. Isolate file failures in Current, Chats and Vault. Retest delivery, stale selection, permission changes and remaining QA-0048 defects. |
| .82.7 | Run full regression and acceptance checks before any separate GitHub Actions test publication. |
| .83 | Durable alias evidence, shared scoped bytes, version-safe new placements #63, category backfill, verified document replay, inline Readable markers and selective regeneration. No historical rewrite. Qualify scoped Claude history and shared project coverage. |
| .84 | Prove normal and background v3 adoption, recovery, Configuration and migration. Visual redesign stays subject to a separate review. Assess local redacted diagnostics and capability isolation. |
| .85 if needed | Chrome/Edge, scale, replica conflicts, restart, restore, mixed clients and rollback. Acceptance remains mandatory even if stages merge. |
| 0.2.3 RC | ChatGPT + Claude + Working Vault v3 + Readable Vault. Gemini/Grok remain trials outside Store. |
| 0.3.0 / 0.3.1 / 0.3.2 | Gemini and Grok / researched providers with chats and uploads, generated formats as ready / Editable Vault separately. |

Post-RC research includes #70 API response attribution and #59 Gemini/Grok API validation. Revisit populated Claude Channels, triggers and Cowork around 0.3.1 subject to access. No Memory or DOM automation.

## 22 December 2026 · .80 test scope and remaining gates

QA-0046 and HUM-0005 support continued isolated testing. Grok text, Markdown and reload fixes held. Field notes cite an unconfirmed checkout hash, so QA-0047 records the Actions digest. Drive preserved the fork but normal reads failed closed. RES-0019D found overwritten paths and transcoded previews. ChatGPT C1/C2 have synthetic evidence only. Long Gemini pagination and Grok branch switching remain open.

- .80 QA-0047 / HUM-0006 / RES-0020: #56 indexed reconciliation in independent batches, local checkpoint/reset/defer, inert checksummed copies of verified missing Markdown, read-only receipt fork diagnosis. #53 restriction preview and comparison only. Claude capture revision 3 isolates shared output paths. Observe the exact files_v2 path before granting original coverage.
- Keep all v2 content. No activation, automatic merge, deletion or legacy cleanup. Resume requires a fresh preview. Reset only clears progress. Portable scheduling, full inventory (Trash, revisions, local edits, originals), portable conflict handling and actual post-cutover rollback remain open before Store. #57 reuse remains gated.
- .81 continue common services, Configuration and provider parity. .82 acceptance includes recovery and test replicas. Gemini/Grok trials stay outside public v3 scope through .82.

## 22 December 2026 · .79–.82 (supersedes earlier scheduling)

- **.79** QA-0045 found missing Grok replies under display:contents, Markdown escaping and stale snapshots. QA-0046 retests these and checks permanent trial hosts in the test source only. #59 separates page readers from UI and Worker. RES-0019A/B continue through .82. C/D address ChatGPT parent/media and Claude attachment failures. #56 developer preview uses only the registered v2 index, current local restrictions, fresh selected paths and verified v3 readback. No conversion, activation, binary reuse or deletion. HUM-0005 tests interruptions.
- **.80** #56 reconciliation, resumable exceptions, protected Legacy Archive and rollback. #53 portable policy preview with explicit consent. #57 optional verified ChatGPT binary reuse after eligibility evidence.
- **.81** Close shared capture/storage bypasses, upload and Readable parity, configuration history #54. For each ChatGPT and Claude bypass record caller, shared replacement, regression and remaining exception. Use Gemini and Grok as reference adapters and experimental consumers only.
- **.82** Repeat Chrome/Edge, large vault, recovery, isolated Drive replica and permission tests. HUM-0004 H2/H3 remain blocked on shared Drive. Require physical evidence for B04/B05. No production promotion of trial providers through .82.
- **0.2.3 RC** first Store v3 update after acceptance and separate approval: ChatGPT, Claude, Working Vault v3 and Readable Vault. Gemini/Grok target 0.3.0, wider chat and upload coverage 0.3.1, Editable Vault 0.3.2.

### Historical notes

**22 December · .78 trial.** Gemini and Grok support manual visible transcript previews and local downloads on supported routes with optional site permission. QA-0045 and RES-0018 pending. No background, Vault, owner or original-byte claims for either. Complete adapters remain open. ChatGPT DIL test recovered 26 of 26 media references in the flat sample. 259 parent references unresolved. Keep page review outside canonical storage. HUM-0004 required before concurrent writer qualification. #56 and #57 unchanged.


## 22 December 2026 · Upgrade path amendment (supersedes customer file-migration approach)

See [Vault Rebuild, Archive Policy and Legacy Preservation](vault-rebuild-archive-policy-2026-12-22.md), #56, #57; policy/configuration work remains in #53/#54. For existing Store users, **build a new v3 from provider CSD**, not by converting v2 Markdown into CSD. Import policy only after an explicit preview; preserve v2 throughout capture and reconciliation. Allow verified local reuse of eligible large ChatGPT binary originals as an optional acquisition optimization, never an assumption of equivalence. Readable HTML/Markdown is generated from committed v3 CSD. Unrecovered historical content may be kept separately or placed in a protected Legacy Archive under Readable Vault. Cleanup follows individual user choice and verified copy/manifest safeguards. Keep v3/Readable/Chrome/Edge/Drive/multi-browser recovery gates and the **0.2.3 RC first Store v3 release** target unchanged; earlier “migration” references elsewhere in this plan are historical wording pending #56.


**21 December 2026 · .77 field candidate** · [QA-0044](QA-0044-Background.md), [RES-0017](../research/RES-0017-Uploads.md), [HUM-0003](HUM-0003-Storage.md). Supersedes the .76 progress note. QA-0043 reported 31 passes, 232 Windows suites and exact recovery. HUM-0002 confirmed sequential Drive copies only. H3 remains open and H5 used one chat. Frame evidence does not qualify the original D1–D3 matrix.

- [x] .77 Local restrictive chat filter, adjustable periodic scans, snapshot-aware tabs, verified upload batch command and completed-job status. Keep ordinary v2 and opt-in v3 isolated.
- [ ] #53 Verify access loss, conflict handling, checkpoint recovery and 20+ physical chats. Complete portable policies, Library item exclusions, independent category scheduling and consistent archive status before enabling expanded writes.
- [ ] #54 Add verified last check, last semantic change and next scheduled check to Configuration, qualify explicit agent settings. Exclude Memory.
- [ ] #55 Test original bytes and branches independently of inline source. Qualify automatic background acquisition before enabling it. Safe visual previews and Store comparison pending.
- [ ] .78 Gemini then Grok on shared services. Require storage acceptance before default migration. 0.2.3 RC and first Store update retain ChatGPT, Claude, Working Vault v3 and Readable Vault. 0.3.0 adds Gemini and Grok, 0.3.1 covers researched providers for conversations and user uploads, 0.3.2 adds Editable Vault.


**21 December · .76 in progress.** [QA-0042 findings, Readable Vault acceptance and Archive Policy](0.2.2.76-acceptance.md). S05 and S07 require field retest. Preserve v2 and current activation until explicit migration.

**20 December 2026 · Maintainer decision.** The 0.2.3 RC and first Store update include ChatGPT, Claude, Working Vault v3 and Readable Vault v1. Add Gemini and Grok in 0.3.0, the remaining researched providers in 0.3.1 and Editable Vault in 0.3.2. Existing users keep v2 until a verified migration and explicit activation.

## Next development checkpoints

The .74 checkpoint is b1e7e8e. Numbers after .74 are planning targets. Work package IDs describe scope and no longer imply execution order. The tasks below group the engineering requirements later in this document. Corrections can consume extra build numbers. Use the existing GitHub Actions test artifact format on the integration branch.

| Target | Work | Evidence needed |
| --- | --- | --- |
| .73–.74 delivered | Monitoring, Claude evidence and shared commands | QA-0041 confirmed QA-0040 fixes. S01 and S04 carry forward. V2 remains authoritative. |
| .75 | Working Vault v3, Claude D1–D8, [incremental artifact acquisition](../specifications/csd-composite-artifacts.md#incremental-artifact-acquisition) | Start with BUG-03–05. Verify isolated capture and recovery, scoped maintenance and restore, immutable late links, old readers, exact identity, peer retention and bounded journal growth. [QA-0042](QA-0042-Working-Vault.md). |
| .76 | Readable Vault v1 and storage acceptance together | Separate protected Obsidian Markdown and offline HTML with main.html from one saved capture. On disposable copies test Chrome, Edge, concurrent installations, Drive sync, large originals, restart, interrupted migration, offline reconstruction, GEM-A4 and rollback. |
| .77 | Common services and architecture qualification (rev.13–15) | Unify monitoring, maintenance, Tools, Monitor, status, localization and settings. Run independent provider and storage substitution tests before adding adapters. |
| .78 | Gemini and Grok in one development build (rev.12.16–17) | Verify Gemini, freeze shared code, add Grok and inspect both diffs. Requalify any shared changes. No additional Store provider yet. |

The [architecture roadmap](0.2.2-architecture-completion-roadmap.md) defines the boundaries. This document orders the work and the [backlog](../../TODO_v0.2.md) tracks it. The [release requirements and provider matrix](multi-provider-release-qualification.md) govern promotion. The isolated storage baseline is [.72 / rev.12.15](QA-0039-Vault-V3.md) at `35588ca`. Subsequent versions are targets until allocated. This plan records no release approval, schema activation or permission change.

**13 December · [CSD artifact and conversation graph plan](csd-artifacts-and-conversation-graphs.md).** Define artifact identity and observed topology before the first Current/Download implementation. Require preservation of admitted observations throughout the architecture. Exhaustive discovery, public all-branch export and graph navigation are outside the four-provider release minimum.

**13 December · Integration order.** Follow the [single development line](0.2.2-architecture-completion-roadmap.md#single-integration-line). [Storage Command .54](0.2.2-rev12.12.2-storage-command.md) preserves the .50 registry and .51–.53 capture and selection fixes. Continue 12.12.3–6 and [QA-0027](QA-0027-Storage-Command.md). The [P0 review](../research/RES-0007A-0008A-P0-review.md) records what remains unverified on Gemini and Grok. Vault v3 development, migration and Store qualification retain their order.

**17 December · [Background Storage Contract and monitoring unit](rev12.15-monitoring-storage-checkpoint.md).** Common polling typed test-root capture, durable monitor checkpoint and one normal settings Apply are implemented in development. Storage profiles are capability declarations; none is production qualified. Actual provider/scheduler parity, profile retention/head index, safe drain and migration remain gates. No .72 promoted.

**18 December · Retention review checkpoint.** The development Storage Port can review all scoped generations, exact reference evidence and accepted typed-job pins for each profile, without changing the archive. Candidate nomination is conservative and non-atomic; scalable review, peer pins, explicit downgrade and crash-safe retirement remain gates. No profile qualifies from this checkpoint.

**18 December · Resumable generation inventory.** Scope-bound paginated CSD generation and typed-address evidence, resumable source verification and exact reference probes are implemented on the development FSA backend. Derived pages cannot authorize deletion; whole-scope target/peer pin reconciliation and native/cloud scale remain gates.

## Decision and sequence

| Order | Work and exit decision | Where it runs |
| --- | --- | --- |
| [12.10–12.12](#finish-capture-and-jobs) | Record preservation evidence; deliver the first contract-driven Current/Download and archive/storage slices. Incomplete isolated legacy functions permitted in development only. | Development, Vault v2 and independent test backend |
| [12.13](#provider-contract) | Complete provider boundary across the remaining operations, after the minimal adapter and Current/Download slice in 12.11. | ChatGPT, Claude, isolated test adapter |
| [12.14](#storage-contract) | Complete storage boundary across remaining archive/maintenance operations; isolate Markdown persistence and qualify recovery/scale. | Vault v2 and an independent test implementation |
| [12.15](#canonical-storage) | Save, reopen, update and recover canonical CSD records. Rebuild derived indexes offline. | Separate test Vault v3, v2 regression |
| [13–15](#common-services-and-validation) | Complete common monitoring, UI and independent substitution tests. Decide on architecture acceptance. | Both storage versions and supported provider scopes |
| [12.16 and 12.17](#two-adapter-trials) | Integrate Gemini, freeze the shared implementation, then integrate Grok. Measure which files changed. | Development and QA only |
| [Migration](#migration-and-activation) | Assess v2, stage v3 separately, reconcile, rehearse activation and rollback. | Disposable copies first, then the qualified migration assistant |
| [0.2.3](#store-releases) | Qualify ChatGPT and Claude with v3 and Readable Vault v1. Observe upgrades and handle corrections. | Chrome Web Store, existing listing |
| [0.3.0](#four-provider-qualification) | Verify all ten mandatory rows for each provider on the same package and repeat the migration routes. | Chrome Web Store, same listing |
| [0.3.1](#store-releases) | Chat and original upload export for all researched providers. | Chrome Web Store, same listing |
| [0.3.2](#store-releases) | Editable Vault with local Markdown import and history. | Chrome Web Store, same listing |
| [0.4.x direction](csd-artifacts-and-conversation-graphs.md#after-the-four-provider-release) | Explore trees, compare variants, link chat families and derive Canvas, per-message exports and provenance-aware research indexes. | Separate Explorer and Research backlog |

The previous schedule put all of #26 after rev.15. Its storage implementation and independent Vault reader now belong to 12.15. Migration design and fixtures start there too. User migration, switching write authority and the production upgrade decision remain after .78 and requalification. The optional GitHub developer snapshot may follow scoped acceptance of the new 12.12 architecture checkpoint; disclose incomplete legacy capabilities. Full capture/job parity remains required before Store release.

## Starting evidence

The original contract-first planning baseline was development branch `dev/v0.2.2-rev9-capability-contract` at `123b81c9`. Runtime **0.2.2.47 / rev.12.10** is a candidate. The [QA-0025 review](QA-0025-Results-Review.md) records 189/189 native suites and package and worker checks at `e95d1b1c`. It also distinguishes the observed installed version from exact package provenance. [QA-0025A](QA-0025A-Targeted-Rev1210-Acceptance.md) has produced positive preservation and write-economy evidence, with remaining queue, coverage, UI and restart gaps. See the [contract-first plan](0.2.2-rev12.11-12.12-contract-first-plan.md). Full rev.12.10 and capture milestone acceptance are not claimed.

**Capture checkpoint update.** [0.2.2.49](0.2.2-rev12.11.1-contract-capture.md) exercises the registered Current and Download routes. [Normalization tests N01–N05](0.2.2-rev12.11-12.12-contract-first-plan.md#normalization-acceptance) are now required for 12.11 acceptance after the synthetic reproduction in #49.

Two local experiments motivate the order. Reproduce them as permanent regression tests. They used synthetic data and carry no live-provider acceptance.

| Observation | Engineering consequence |
| --- | --- |
| A registered fixture could bind its account and read Current. Journal startup tried to obtain its missing Writer. Manual Download rejected its scope without storage validation. Declaring original access alone required Library inventory. | Separate account verification, download, optional storage and conversation-scoped resource access before integrating another provider. |
| Changing only a native document observation ID changed the CSD revision. The Markdown rendering stayed identical. In both ChatGPT and Claude v2 test writes, only the preservation evidence line differed. The file and chat index lacked the original observation ID. | A digest can signal a change without retaining the changed identity. Verify stored objects and relations on reopen. Never claim lossless reconstruction from v2 text. |
| The existing [archive substitution test](../../tests/rev125-archive-storage.test.js) covers two providers with v2 and a test JSON backend. The [portable CSD test](../../tests/rev11-portable-csd.test.js) covers independent document reading. | Extend these tests to real persisted v3 generations, assets, interrupted writes and offline enumeration. The JSON test backend has no production durability guarantee. |

## Rules for every revision

1. **One way across each boundary.** Only registered Provider Contract operations connect an adapter and CAE. Only registered Storage Contract operations connect shared services and a storage implementation. The composition layer selects implementations. A registry exposes a validated set of operations and data contracts, never an unrestricted service object.
2. **Stop on a missing CAE operation.** Record the smallest failing case. Stop the dependent integration. In a separate change, revise the shared contract and modules, move ChatGPT, Claude and any already integrated adapter or backend onto that path, remove the bypass and rerun their positive and negative tests. Resume on the accepted common revision. A hidden branch, callback to a legacy controller or dummy Writer fails review.
3. **Describe actual provider limits.** When the provider withholds data, represent the observed restriction, uncertainty or partial coverage. Keep the prior verified content. Do not invent a capability, return an empty success or relax a mandatory Store criterion. Research may continue independently. A missing operation in CAE cannot be waived as a provider limitation.
4. **Protect scope and ownership.** Bind provider, account/workspace, conversation and branch where applicable. For storage, also pin the verified physical root, backend and expected revision. Recheck before publication or delivery after an asynchronous step. A switch, revocation or ambiguous match stops the affected action. UI visibility, a URL and file timestamps alone confer no authority.
5. **Keep the archive local and limited.** Preserve supported user-visible content, explicit user-authored instructions and selected settings. Exclude account and project Memory, inferred profiles, hidden reasoning, credentials, signed transport URLs and unrelated connector data. Keep evidence sanitized. Keep offline reading possible without browser state, network access or a paid service.

For each revision the developer records the base and candidate, changed interfaces and call sites, retired paths, compatibility readers, tests and remaining gaps. The tester records observed runtime, scope, expected and actual outcomes and evidence for each case. Use PASS, FAIL, BLOCKED or NOT TESTED. Missing CI or package IDs do not delay functional QA. Developers reconcile source, artifacts and checks before promotion. Follow the [QA procedure](QA-operator-and-destructive-scope.md) and [assignment register](QA-assignment-register.md) for standalone assignments. The scenarios below are planning criteria.

## Finish capture and jobs

**Revised 13 December: architecture first.** The [detailed 12.11–12.12 plan](0.2.2-rev12.11-12.12-contract-first-plan.md) supersedes the former legacy stabilization sequence. Use the [audit action plan](0.2.2-audit-action-plan.md), [validation matrix](0.2.2-audit-validation-matrix.md) and [parity ledger](0.2.3-capability-parity-ledger.md) for carried requirements. New common paths must enforce both contracts; isolated residual legacy features may be temporarily unavailable in development, but data safety, recovery for enabled mutations and product release criteria are not waived.

| Revision | Work | Exit |
| --- | --- | --- |
| 12.10 | Record QA-0025/0025A positive findings and remaining defects. Preserve A1–A4 and WE-01 regression evidence. | Known gaps documented; no full acceptance claimed. |
| 12.11 | Map sanitized ChatGPT and Claude responses to typed nodes, active path, observed graph and links. Exercise shared Current, Selection, CSD and Download without storage, including a minimal synthetic adapter. | Actual packaged startup and downloads. G01–G03, selection isolation, negative scope and capability checks, zero new bypasses. Pass N01–N05 on both adapters before accepting capture. |
| 12.12 | One dialogue job, initial Storage Registry and Port, v2 physical storage, typed readback, alternate test backend and checked recovery. Carry graph scope, revision and path evidence through restart. | ChatGPT and Claude on v2 and the independent backend. Verify G02–G04, A1–A3, write economy, single ownership and receipts after restart. Disclose unavailable legacy routes and per-backend coverage. Reopen admitted fragments with their positions, links and reasons for omissions. Disclose v2 losses. |

Move broad journal retention/scale and receipt reconciliation to 12.14–12.15, full mixed job and resource-only retry to completion of the relevant contract operations and rev.13–15, queue churn to common monitoring, and remaining UI to common shell. The detailed plan assigns every carried group. Keep [journal v1](../specifications/vault-service-journal-v1.md) and historical readers; no automatic retirement or schema migration. #40 / RES-0006A remain independent. Critical preservation/recovery problems in any enabled path must be fixed or the path safely disabled now.

A scoped 12.12 developer checkpoint may be separately accepted and optionally published under [RELEASING](../../RELEASING.md), with explicit limitations; not a Store candidate. No release is required to begin 12.13.

## Provider contract

**12.13 · #5, #31, #43, #47, #48.** Finish the boundary started in 12.11; retain its tested slice and extend only remaining operations. Start with [Provider Contract](../../contracts/provider.js), [Registry](../../providers/registry.js) and the [capability specification](../specifications/provider-capability-contract-v1.md). Change existing adapters before adding Gemini.

| Step | Work | Proof |
| --- | --- | --- |
| 12.13.1 | Extend the 12.11 dependency ledger and tests across remaining job/storage profiles, worker, bootstrap, content bridge, panel, popup, Options and background bindings. | All remaining provider bypasses removed or explicitly isolated compatibility readers; negative boundary tests pass. |
| 12.13.2 | Extend the 12.11 independent identity/rendering/delivery/storage path to remaining supported operations; retire compatibility admission bypasses. | Keep the storage-free minimal adapter and actual Download negative controls green; remaining operations have explicit capability and identity checks. |
| 12.13.3 | Separate current-conversation resource evidence from full Library discovery. Version the capability or scope mapping and validate hooks, provenance and readiness. Supply compatibility mapping for existing declarations. Bind an original to its artifact, node, placement and revision. Research eligible generation inputs separately from results. | An attachment can be verified under its message without advertising a Library. A catalog without byte access cannot claim originals. A preview, an HTML error or an unverified redirect never counts as original bytes. G05 covers shared bytes, off-path assets, scope limits and unavailable originals. |
| 12.13.4 | Move existing provider calls onto the same contract. Check passive startup, active request, retry, cancellation, partial data, storage disabled and revoked access. | ChatGPT and Claude retain accepted actions. A novel descriptor works without a controller change. Unregistered operations and missing or stale identities fail closed. |

Prioritize #28 and #29 within 12.13. Verify late gallery links, remapping and metadata order against the same resolved observations. Exercise stale resource timestamps, equivalent MIME values and genuine conflicts in both input orders. Preserve exact identity and existing absence safeguards. Separately qualify lifecycle and duplicate behavior on supported live fixtures in rev.13.

Adapters may use their own provider's API or visible page DOM to observe data. They return typed observations, identities, content, locators, evidence and errors. They cannot manipulate CAE UI, select a destination, create a Writer or renderer, schedule jobs or call another adapter. Shared code cannot reach around the Registry to read private adapter state. An adapter-specific protocol translator stays inside the adapter.

## Storage contract

**12.14 · #5, #7, #26, #31, #39, #42, #47.** Complete the initial dialogue port/registry delivered in 12.12, including typed receipt reconciliation, recovery/retention and bounded Integrity. Extend the [Storage and Writer contract](../specifications/storage-writer-contract-v1.md) and [existing per-conversation port](../../lib/archive-storage-port.js). Reuse the common Writer Coordinator. Registry selection is explicit for an opened root. Reject an unknown schema or incompatible writer before mutation.

| Step | Remove the current dependency | Required behavior |
| --- | --- | --- |
| 12.14.1 | Map direct v2 calls in manual jobs, workspace snapshots, sync, Library, settings, Activity, Integrity, Trash, repair and migration. Identify every loader and the owner of every stored field. | Publish a call-site ledger with logical operation, scope, read/write set, expected revision, recovery path, replacement and retirement test. |
| 12.14.2 | Replace caller-selected `vaultV2(...)`, path building, Markdown header parsing, rendered-text comparisons and direct index writes. Keep v2 details in its backend and narrow legacy readers. Generalize the port for independently identified artifacts, typed links and payload verification. | Common services request committed records, scope, coverage, revisions, assets and lifecycle by logical ID. v2 may return legacy text with explicit provenance and unknown semantic fields. It must not synthesize a complete historical CSD. Resolve references by scoped identities. Missing external relations cannot trigger deletion or make a local chat unreadable. |
| 12.14.3 | Move queue replay, conflicts, Trash/restore, registry, verification and repair to typed commands. Separate provider revision, verified content, observed completeness, placement and local integrity. | Common code can enumerate, prepare, conditionally commit, recover and verify without a physical path. Test different names and layouts, aliases of one folder, two roots, same-scope contention and independent workspaces. |
| 12.14.4 | Extend the 12.12 substitution and fault controls to remaining enabled operations. Define recovery/retention and bounded Integrity; test dense/sparse 38,000-record fixtures and interruptions (A5, SJ-03–08, DC-08); finish scale proof with v3 in 12.15. | Four combinations preserve equivalent outcomes; no unique evidence retired, old readers remain, bounded work measured. Changing storage requires no UI, job or provider logic change. Complete the [version comparison tests](csd-artifacts-and-conversation-graphs.md#comparing-revisions) before 12.15. Do not replace data on normalizer drift alone. |

**Mandatory G07 extension · [GEM-A4.14](../../tests/fixtures/gem-a4/README.md#gem-a414).** Run 14.1–14.5 with registered synthetic input before closing 12.14. Verify all nested targets, repeated occurrences, hidden-by-layout changes, missing and corrupt dependencies, older-reader edits and the two access scopes in both orders. Apply the [CSD rules](../specifications/csd-composite-artifacts.md). Compare actual readback with fixture data. Record any v2 losses. Keep [field evidence](../research/RES-0007B-gem-a4-owner-share.md) separate from deterministic results.

Common renderers may produce Markdown and providers may supply Markdown source. The forbidden dependency is treating that rendering as the shared record of identity, revision or completeness. The v2 backend still protects edited Markdown according to #39. A provider adapter cannot decide the on-disk layout.

Before reopening parallel runtime work, run the [12.14 independent change trial](0.2.2-architecture-completion-roadmap.md#single-integration-line) against stable provider, CSD and storage interfaces. Retain a single integration owner for manifest versions and evidence.

## Canonical storage

**12.15 · #7, #26, #31, #39, #42–44.** Implement v3 in a separate disposable root selected by the development profile. Keep v2 authoritative for existing users. No automatic mirror, background conversion, reuse of a test root as production or simultaneous writes to two authoritative archives. Optional separate Readable Vault is a derived MD/HTML conversation-only projection of verified commits, with local import reserved for Editable Vault in 0.3.2. See [profile acceptance](../specifications/readable-vault-v1.md). Canonical V3/HTML integrity failures are never edits. Retire new V1 migration from runtime; preserve legacy recovery and source until safe.

Use **one canonical CSD document per independently identified provider artifact**. Apply the shared identity, metadata, typed content, resources, relations, provenance, coverage and integrity model to currently supported ChatGPT and Claude kinds first. Inline-only elements retain their parent document. A physical companion, derived view or operational receipt does not acquire provider identity by being a separate file.

### Record ownership

| Data | Authority and representation | Check on reopen |
| --- | --- | --- |
| Conversation | Store admitted nodes and edges, selected-path evidence, branch-specific placements, typed links and independent coverage. Each new-chat fork keeps its own key and supplied prefix. | Resolve message order, unanswered and attachment-only turns, stable anchors, repeated relations, visible tool activity, source TeX and native revisions. A partial selection cannot replace a fuller graph. |
| Admitted source fragments (#49) | Store the permitted source, occurrence, order and provenance independently of derived interpretations. Link gaps to safe reason codes. | Reinterpret a retained fragment with a newer decoder offline. Verify the source and links are unchanged. Missing historical data remains unknown. |
| Local revisions and annotations | Editor-owned fields or separate linked records, bound to stable objects and a base revision. Only a coordinated import of managed Markdown may add a local text version under the 0.3.2 Editable Vault policy. Existing optional editor-owned metadata remains preserved. | A provider refresh preserves them. Ambiguous targets remain unresolved. Portable exports omit local-only material unless requested. No editor UI required. |
| Documents, images and payloads | Keep a separate typed record for a provider-identified artifact. Prefer structured JSON and verified external originals with MIME, length, digest and safe relative references. Consider small embedded payloads for portable export separately. | Validate bytes and links independently. Preserve the same artifact across several placements. Distinguish inventory, extracted content, previews and originals. Never invent a generation prompt. |
| Workspace data | Typed project, container, instruction, source inventory, configuration, Library and lifecycle records. | Preserve supported personalization, pasted material and accessible originals with explicit availability. Preserve metadata when access is incomplete. Never infer deletion from a partial inventory. |
| Coordination and views | Checked commit evidence lives outside the record it verifies. Derived indexes, Markdown for Obsidian, HTML and search views can be regenerated. | Rebuild derived views from committed content. Hold changed output for review. Only Editable Vault may import mapped edits. Never overwrite untracked files. Repair HTML only from verified canonical evidence. Changing language, formatting or a view cannot change the archived conversation. |

### Implementation order

1. **12.15.1 · Schema and fixtures.** Specify the envelope, forward/legacy handling, size limits, identifiers, reference closure, coverage and compatibility table. Version the extension to the [semantic schema](../specifications/csd-semantic-v2.schema.json) for scoped external links, observed topology and deterministic semantic hashes. Keep original readers and hash verification. Separate provider semantic hash, whole-file byte hash and resource digests. Repeat the two-observation-ID test after discarding all runtime state.
2. **12.15.2 · Checked writes.** Prepare immutable candidate bytes and verified assets. Acquire the scoped guard, recheck root, owner and predecessor. Publish a recoverable generation and receipt in documented order. Verify the committed bytes and references before reporting success. Readers see a verified generation or an explicit unresolved state. Exercise interruption at every boundary, duplicate receipt, disk-full, lost permission, contention and a changed predecessor.
3. **12.15.3 · Updates and repair.** Confirm identical recapture is a no-op, later verified append is safe and a conflicting sibling is retained separately. Preserve prior content before a justified non-prefix replacement. A weaker observation cannot downgrade stronger evidence. Test capture racing a local update. A legitimate annotation changes byte integrity without changing the provider semantic hash. Uncommitted external edits, including valid JSON with changed whitespace, are integrity errors. Preserve the suspect bytes and require explicit checked recovery. Detect an admitted change outside the selected path even when its rendering stays identical. Recheck revision order independently.
4. **12.15.4 · Independent reader.** Extend the [portable reader](../../tools/csd-reader.js) or supply an independent Vault reader. From a copied root without Chrome or a provider session, enumerate committed records, verify revisions and assets, resolve references, reconstruct disposable indexes and render Markdown/HTML. Report corruption and unsupported versions. An index rebuild cannot legitimize an uncommitted file. Rebuild the relation index. Verify each forked chat in isolation and distinguish an unavailable origin from a damaged required payload. Repeat N05 on committed records after discarding caches. An unavailable or failing decoder must leave the original readable.
5. **12.15.5 · Compatibility rehearsal.** Run the same manual and background observations through v2 and isolated v3 on ChatGPT and Claude. Compare logical outcomes and list v2-only losses. Verify cold reopen, bounded journals, indexed Integrity, recovery, storage growth, bytes rewritten and elapsed time on small and large workspaces. Capture a migration assessment fixture for every exception class below.

**Mandatory G07 extension · [GEM-A4.15](../../tests/fixtures/gem-a4/README.md#gem-a415).** Repeat 14.1–14.5 on checked v3 records and pass 15.1–15.4. Verify independent cold reopen on a copied root, interrupted updates, isolated failures and scope-filtered projections. Exclude the test input and reference HTML from the reader's environment. Require a separate result for every row before 12.15 exit.

**Exit.** Remove all browser state in a test copy and recover the same verified semantic identities, asset hashes, relations and lifecycle decisions offline. Demonstrate that switching back to the untouched v2 test root leaves its bytes intact. An in-memory JSON map or export-only round trip cannot certify this stage. Include G04 and G06–G07 for interrupted publication, linked chats and independently identified artifacts.

## Two adapter trials

Research both providers in parallel. Integrate sequentially in one codebase using the development profile. Do not apply both historical prototype patches wholesale. Keep their provider-specific observations and sanitized fixtures. Build the first integration against the accepted contracts.

| Gate | Required trial | Cases that must fail safely |
| --- | --- | --- |
| **12.16 · Gemini** | Prove identity, selected open conversation, all observed prompts and answers, CSD and Download without Vault. Then verify uploaded and generated image handling independently. Write via the common service to isolated v3. | Account route changes while bootstrap data is stale, unsupported answer shape after a valid prompt, unanswered prompt, malformed or repeated page, inaccessible image, preview-only bytes. Never mix accounts or report missing data as complete. |
| **12.17 · Grok** | Record the accepted common commit after Gemini. Repeat the same scopes on that base. Preserve response ancestry and the demonstrably selected branch, then exercise the common image and archive paths. | More server nodes than visible turns, an ID that identifies a response without proving the active leaf, a missing parent/body, cycle, branch switch during read or temporary chat. Preserve uncertainty and the prior archive. |

For each provider keep three results separate — **text → CSD → Download**, **message → verified image bytes**, **CSD and companions → v3 → cold read**. Test both successful and unavailable resources. The text path must work without Library, monitoring or a chosen Vault. Inactive capabilities must not create broken controls or background calls.

Repeat G08 for Gemini and Grok. Compare observed edges, active-node evidence, history limits, branch-specific resources and unresolved relations. A path-only provider must work through the same contract without pretending to supply its whole tree.

Compare each integration with its base. The expected diff contains the provider directory, declaration, registration/build allowlist, necessary host wiring, fixtures and tests. Count and review changes outside these areas. For an existing capability the target is **zero changes to shared behavior**. A common defect invokes the stop rule, then a new fixed base and a repeat of the trials. Preserve the first failed comparison.

Full provider qualification is later. Record unavailable live evidence separately from contract failures. A provider-side restriction can limit development scope while ChatGPT work continues. It cannot count as a positive trial or qualify a mandatory feature. Keep Gemini and Grok v2 support conditional on the existing contract. Do not add a special v2 path for either.

## Common services and validation

The [UX and engineering checks](0.2.2-audit-validation-matrix.md) stay in force. Test shared behavior against equal capabilities and make missing capabilities explicit.

| Revision | Work | Evidence required to retire the old path |
| --- | --- | --- |
| **13.1 · Monitoring** | One scheduler, enrollment, event/polling input, settlement, retry, cooldown and cancellation. Move durable queues and history with versioned readers. Separate conversation, source, catalog and original policies. Monitor only enrolled scopes. | With the panel closed, capture a later turn exactly once. Pause, resume, revoke access, switch scope, restart the worker and retry. No duplicate scheduler, lost accepted task or orphaned claim. Preserve ChatGPT active/workspace behavior. On a permitted graph observation, detect an inactive-only change without counting a new active turn. Never prune an unseen alternative. |
| **13.2 · Lifecycle and settings** | Apply popup drafts together. Preserve immediate panel Library settings and staged chat settings. Use common commands for reconciliation, deletion evidence, Trash and restore. Keep #39 scoped to v2. | No false deletion from a partial inventory. A reused ID in another workspace is unaffected. Closing a draft discards staged changes. Destructive actions revalidate the scoped plan and consent. |
| **13.3 · Activity** | One correlated operation feed for popup, panel, widget, badge, history and diagnostics. Separate user action from wait, retry and historical failure. | A saved partial result identifies what is missing and how to retry. Old failures cannot latch a current intervention indicator. Reports remain bounded and redact private details. |
| **14.1 · Shell and services** | Give each region one owner. Migrate Monitor, Tools, Integrity, maintenance and recovery. Consume typed commands and view data. | Remove legacy UI dispatch after route parity. Opening sections in different orders gives the same geometry. Ordinary work shows action, progress and outcome. Technical IDs and receipts stay in details. |
| **14.2 · Operational views** | Unify Current, Chats, Files, Configuration, Trash and migration navigation. Reuse section definitions and capability checks. Keep filters, focus, selection and destination within the originating scope. | One action for a ready current-chat download or connected Vault save. Measure bulk and selective routes against UX-02. One command per gesture. No forced jump to Monitor. Hidden selections and partial scope remain visible. |
| **14.3 · Settings and languages** | Provide contextual export settings, Apply/Cancel/Back and catalog-driven labels, plurals, errors, accessible names and tooltips. | Default and expanded test languages run from the package. Verify widths down to 320 CSS px, long titles, zoom, keyboard navigation and a removed/reordered section. Back cannot start an export. No new language branch in business logic. |
| **15 · Independent review** | Freeze the candidate. Audit dependencies, parity and installable builds. Repeat with a novel provider ID and an independent storage layout. Exercise [G01–G09](csd-artifacts-and-conversation-graphs.md#acceptance-cases), including linear parity and migration rehearsal on copies. | A provider change requires no service or UI change. A backend change requires no provider or UI change. Verify real supported scopes, cold starts, fault recovery, mixed versions, original hashes, lifecycle and rollback. Record product-only gaps separately. |

Primary issues are #5, #7, #9–10, #19, #22, #27–30, #33–36 and #47 for rev.13, then #4, #13–14, #23, #30, #36–38, #41 and #45–47 for rev.14. #5, #31 and #48 own the final independent checks. Rev.15 decides architectural readiness. It does not activate a user's v3 Vault.

### Minimum test combinations

| Profile | No storage | Vault v2 | Separate Vault v3 |
| --- | --- | --- | --- |
| ChatGPT | Current, selection, Download | Full released behavior and recovery | Full parity, cold read, upgrade and rollback |
| Claude | Current and supported downloads | Preserve accepted development behavior | Supported paths and negative cases, then all mandatory product rows |
| Gemini and Grok, each | Minimal Current trial and scoped resources | Only capabilities the existing backend can satisfy, otherwise explicit unavailability | Minimal write and reopen, then all mandatory product rows |
| Independent fixture | No Writer, no prompts for folder access | Exercise common paths where declared | Repeat on v3 and a separate substitute backend with a different layout |

Also run equal remote IDs across providers and workspaces, two tabs switching accounts, two handles for one root, two independent roots, contention and a revoked permission. The independent substitutes remain required even with four real adapters. A simulated provider or backend proves the contract case only.

## Migration and activation

**#26, #7, #27, #39, #42–44 · implement the assessment and recovery fixtures early. Qualify the user path after .78 and requalification.** A fresh install can create an empty v3 Vault. Existing v2 users may defer and continue supported v2 workflows. An extension update, reconnect, opening Options or discovering an older archive must never start conversion. A v1 source follows the already supported import route on a separate copy before v2 assessment. Do not silently chain conversions.

### Migration assistant

| State | Operation and persisted evidence | Stop or advance rule |
| --- | --- | --- |
| **M0 · Inspect** | Read the selected source without mutation. Identify schema, physical root, registered workspaces, provider bindings, writer versions, claims, unfinished jobs and receipts. Inventory indexed, unindexed, edited, missing and duplicate files, originals and hashes. | An ambiguous root, unresolved write or unsupported version blocks the affected migration. Report it without clearing claims or repairing the source. |
| **M1 · Plan** | Present counts and bytes per workspace, required free space, reusable originals, local material, incomplete items and optional remote recovery. Record source fingerprint, destination, selection, plan version and approved scope outside the source. | User selects a separate empty destination and approves the plan. Refuse aliases, overlapping trees and unverified ownership. Offer a local-only route. Remote recapture requires explicit scope and a verified account. |
| **M2 · Stage** | Pin source revisions and destination identity. Copy and verify eligible originals locally. Preserve source evidence and convert what is recoverable. Use stable per-item keys and checked checkpoints. | Resume rechecks both roots, plan and completed hashes. Changed inputs invalidate affected work. Retry cannot duplicate a logical record. Cancellation leaves v2 usable and staged data inactive. |
| **M3 · Reconcile** | Re-read the destination offline. Compare every source item to its disposition, logical IDs, revision provenance, asset bytes, relations, indexes and unresolved cases. Review source changes since assessment. | Zero unexplained omissions, new corruption, duplicate active IDs, wrong-scope records or broken verified references. Reconcile all drift. Report any known unavailable source material explicitly. No silent downgrade. |
| **M4 · Activate** | Quiesce affected jobs and writers, verify final source and destination state under the appropriate barriers, persist the activation decision and previous binding. Ask for explicit activation before changing the binding. | Only one authoritative target per scope. Revalidate after confirmation. A competing writer, changed source, unknown activation state or delayed replica that prevents verification keeps writes paused for review. Never infer exclusivity from cloud sync. |
| **M5 · Verify** | Reopen the active target after restart. Run Integrity and independent reading, inspect representative messages and assets, restore compatible enrollment and complete one new checked capture. | Confirm new writes reach only v3. Preserve the v2 tree and the migration report. Old jobs cannot silently replay onto the new root. A failed verification starts recovery. |

### How to handle v2 material

- **Verified originals.** Reuse matching local bytes without redownloading. Copy into the staged destination and verify again. Preserve distinct source associations when bytes are identical. A filename or thumbnail does not establish identity.
- **Markdown only.** Retain exact source material, provenance and separate snapshots. A recovered transcript can describe a path. Mark graph coverage unknown without independent evidence. Do not infer hidden branches, fork points, missing object IDs, delivery evidence or native revisions. Any separately authorized provider re-read adds a new observation. M3–M5 verify known links and distinguish unavailable related files from integrity failures (G09).
- **Local edits and unknown files.** Preserve separately with hashes and origin. Never relabel edited text as a provider response. A collision, unknown owner or ambiguous alias goes to review. Derived Markdown for Obsidian is optional, reproducible and safe against overwriting user edits.
- **Unavailable or deleted remote content.** Preserve the available local record, coverage and lifecycle state. A failed re-fetch cannot erase it. Do not require a live account just to verify local bytes.
- **Unsupported provider or mixed workspace.** Leave excluded branches intact. A package supporting only a subset of providers cannot claim a whole multi-provider root migrated or rewrite another provider's data. Require a verified independent scope or defer the migration.

### Recovery and rollback

1. **Before activation** retain the v2 binding. An interrupted or cancelled run can resume from verified staged checkpoints or be abandoned without changing v2.
2. **During activation** recover the last verified binding from the transition record. If the committed target cannot be established, disable writes for that scope and offer read-only diagnostics. Never choose by folder timestamp.
3. **After activation, before any v3-only changes** pause, verify that v2 is unchanged and the target has no unique writes, then explicitly rebind to it if requested. Keep the v3 copy.
4. **After v3-only changes** preserve the newer generation and all local annotations. Produce a delta inventory and recover forward on v3. A rollback to an older snapshot requires an explicit reconciliation decision and a retained copy of every v3-only record. A binary downgrade cannot reconstruct that data.
5. **Legacy retirement** is a separately scoped future operation. Migration, update and rollback never purge the source or remove unrelated files.

**Rehearsal evidence.** On disposable copies cover a clean workspace, multiple roots and providers, repeated IDs, renamed projects, large originals, edited Markdown, unavailable files, duplicate backups, unresolved receipts, bad checksums, insufficient space, revoked permission, a second writer and restart at every transition. Include a post-activation edit and a new capture before rollback. Publish aggregate counts, hashes of synthetic fixtures, bytes reused and fetched, time, peak additional space and remaining exceptions. For each inclusion set, every source item has exactly one disposition and every committed target has provenance. Any unexplained difference blocks promotion.

## Store releases

The [release procedure](../../RELEASING.md) owns immutable publication records. Store **0.2.1.2** is the maintainer-confirmed legacy baseline. GitHub **v0.2.0.29** is a separate historical reference. Preserve both. Exercise migration and both providers together from the first RC.

| Target | User-visible scope | Go / hold decision |
| --- | --- | --- |
| **0.2.2 development** | Optional GitHub snapshot at 12.12. Subsequent experimental builds stay in development. | No Store submission from this line. Never include a test adapter in a production package. |
| **0.2.3 · RC and first Store update** | ChatGPT + Claude, v3 for new archives, optional verified migration and Readable Vault v1. Preserve supported v2 workflows on deferral. | Require rev.15, M0–M5, both provider columns, fresh install, upgrade from 0.2.1.2, deferral/resume, closed-panel monitoring, Library and Project Source parity. Exclude Gemini and Grok code, hosts and routes. |
| **0.2.3.x · optional corrective release** | Same two-provider profile. Ship separately if field evidence requires a compatibility, recovery, migration, performance or usability correction before expansion. | Reproduce on a disposable case, fix the shared path, verify all affected upgrade states and rerun package gates. Skip if no corrective release is justified. Never defer an archive-integrity defect to the provider launch. |
| **0.3.0 · four-provider Store release** | ChatGPT, Claude, Gemini and Grok, each with declared scope and optional features. Preserve existing archives and provider preferences. | Require the full matrix below, verified upgrade from both deferred v2 and active v3, and a direct upgrade from the legacy Store baseline for users who skipped 0.2.3. Repeat both earlier columns. Editable Vault is outside this release. |
| **0.3.1 · broader coverage** | Add Z.ai, DeepSeek, Kimi, Qwen, Google AI Studio and NotebookLM. Treat Grok in X as an additional Grok surface. | Require chat and original upload export under [§3.1](multi-provider-release-qualification.md) and prove late additions on existing archives. Generated objects ship by demonstrated type. Preserve the first four providers. |
| **0.3.2 · Editable Vault** | Opt-in local Markdown revisions with stable mapping, history and explicit conflict handling. | Preserve provider and local variants through recapture, backfill, downgrade and restart. No reverse sync to providers. |

### For each Store candidate

1. **Build.** Use explicit profiles from one accepted source tree. Record source commit, version, selected providers, hosts, permissions, scripts, languages, package file list and SHA-256. Run native regression, browser suites and MV3 cold start. Inspect the actual installable ZIP on Windows and Linux for portable paths, missing assets, runtime dependency closure and excluded providers (#48).
2. **Exercise the packaged extension.** Test clean install and actual upgrade paths in Chrome, then supported Edge compatibility. Include permission refusal, provider sign-out, offline access, interrupted transfer, reconnect and restart. Inspect Integrity before and after. Keep regression results tied to the exact candidate. Any rebuilt package needs renewed verification.
3. **Review product scope.** Align README, privacy disclosure, purpose of each permission, supported account restrictions, migration and rollback guidance, localized Store copy, current screenshots, changelog and support instructions. Explain active data access, opt-in monitoring, local storage and limitations. Recheck current Store requirements and version availability at submission time.
4. **Publish only after a separate release decision.** Record the accepted immutable source, release branch, tag and matching artifact under the release procedure. Track submission, review outcome and actual availability separately. Recheck the delivered version and perform a first-run and upgrade smoke test on controlled data.
5. **Observe before widening scope.** Review voluntary sanitized reports, failed upgrades, conflicts, unexpected writes, duplicate work, lost permissions and migration exceptions. A confirmed data-loss, scope, privacy, integrity or unrecoverable startup regression blocks expansion. Contain the affected write path, preserve evidence and ship a verified forward correction. Do not assume reinstalling an older package restores an archive. Record a decision to proceed or issue a corrective release. No usage telemetry is required.

## Four-provider qualification

The [ten-row release matrix](multi-provider-release-qualification.md) remains authoritative. Maintain one result per row per provider for the exact combined package. **All 40 cells must pass** for the supported scope. A failed, blocked or untested mandatory cell holds the release. The experiments in 12.16 and 12.17 do not grant any of those results.

| Workstream | Required result beyond the early trials |
| --- | --- |
| ChatGPT | Re-verify every released workflow, including active/workspace enrollment, automatic capture, supported configuration, projects, sources, Library, downloads and Archive/Trash behavior. Preserve v2 and v3 upgrade paths and released settings. |
| Claude | Resolve native response content and original-vs-preview evidence (#29, #40), organization switches (#35), generated images, standard documents, explicit personalization, inventory and durable monitoring. |
| Gemini | Verify selected account and pagination, full observed prompts and answers, accessible extended/Deep Research responses and math, image and document originals, instructions, Library and common monitoring. |
| Grok | Prove selected branch and complete bodies, native cards/documents, temporary-chat handling, inventory, original bytes, explicit settings and common monitoring. Missing or cyclic graph data remains incomplete. |
| Combined package | Exercise the same remote ID in different scopes, simultaneous tabs and providers, opt-in per scope, provider access disabled, workspace change, permission loss, worker restart and deduplication. No unexpected background access or mixed records. |

For every provider verify identity, current prompts, current responses, applicable native response documents, Library inventory, generated image originals, standard document originals, explicit personalization, automatic opt-in chat monitoring and shared CSD/Vault v3. Use positive authenticated examples, negative cases and actual bytes. Catalog entries alone cannot pass transfer. For automatic monitoring, capture another completed turn with the panel closed, then prove pause, retry, restart and revocation. Private Memory never substitutes for personalization.

A provider lacking a mandatory feature stays out of production pending evidence or a separately recorded product decision. Optional historical inventory, full Projects/Notebooks coverage, advanced formats (#25), a full editor, search and RAG do not delay the agreed scope unless needed for released parity or to preserve substantive response content.

## Responsibilities and next decisions

| Owner | Start now | Deliver before the next dependent step |
| --- | --- | --- |
| Lead architect | Reconcile ordering, retention and scope decisions with #7, #26 and #42. Map Provider and Storage boundaries against real callers. | Contract changes, compatibility table, blocked integrations, decisions on open assumptions and reviewed retirement criteria. |
| Developer | Complete outstanding storage and provider evidence from .72, then Readable integration and acceptance. | Reviewed changes, compatibility, reproducible builds and test records per revision. |
| Researcher | Continue Claude RES-0006A. Gather separate Gemini and Grok evidence for identity, response structure, branches, bytes and availability. | Sanitized examples with expected typed results and counterexamples. Label observed, inferred and unavailable data. Supply evidence for each mandatory row before qualification. |
| Tester | Carry [QA-0039](QA-0039-Vault-V3.md) forward on disposable roots. | Reports per build, scope and backend, separate migration and provider matrices. |
| Maintainer | Decide disputed product policies and optional release scope when evidence is ready. | Separate acceptance records for the developer snapshot if wanted, architecture, migration, each RC and each Store publication. |

**Open decisions with deadlines.** Resolve journal retention and automatic packing before any policy change (12.14–12.15); keep current readers and policy until then. Set the default for derived Markdown, storage overhead targets and exception presentation before freezing the migration assistant. Confirm the widget close behavior, one-off selection lifetime and Vault success navigation before 14.3. Resolve mandatory gaps before the corresponding provider release. Until a decision changes them, retain existing settings, user files, release requirements and conservative conflict behavior.

### 20 December · scoped .72 copy tests

See [QA-0039](QA-0039-Vault-V3.md) for the exact copy-only migration boundary, lossless compression and replay, scope checks, native scale and remaining physical handoff gates. See [RES-0010–0013](../research/RES-0010-0013-review.md) for proposed adapter extensions. An indexed legacy file is not evidence of a complete canonical dialogue. No automatic switch or second live archive.
