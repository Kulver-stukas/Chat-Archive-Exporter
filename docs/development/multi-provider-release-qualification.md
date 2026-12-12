# CAE — Staged production releases and minimum provider qualification

**Public sequence agreed 11 December 2026, development order updated 12 December.** Follow the [architecture roadmap](0.2.2-architecture-completion-roadmap.md) and [delivery plan](vault-v3-and-multi-provider-plan.md). The [capability contract](../specifications/provider-capability-contract-v1.md) defines the vocabulary. The requirements below govern promotion. Implementation or inclusion in a test package does not certify public support.

## 1. Sequence and release profiles

| Gate | Objective | Public provider set |
| --- | --- | --- |
| Optional 12.12 developer release | After scoped acceptance of the [contract-first checkpoint](0.2.2-rev12.11-12.12-contract-first-plan.md), publish a documented GitHub-only developer baseline if approved; disclose incomplete legacy functionality | No Store change |
| 12.13–12.15 | Complete the provider/storage boundaries started in 12.11–12.12, then implement canonical v3 records, verified originals and independent reading on isolated test roots | Unchanged |
| 12.16 and 12.17 | Test Gemini first, then Grok on the same core through Provider Contract / Registry | Development only |
| rev.13 | Common Monitoring & Lifecycle; preserve existing scheduling, scope/enrollment, retry, completion, resource/lifecycle evidence | Unchanged |
| rev.14 | Common UI & Service Controllers, settings, Activity, Tools, integrity and removal of legacy controller dispatch | Unchanged |
| rev.15 | Architecture validation: CSD portable round-trip, provider/storage substitution, shared controllers, real-adapter regression | Unchanged; no Store RC |
| Migration and intermediate Store release | #26, explicit recoverable v2 migration, safe deferral, independent verification and rollback after rev.15. Qualify a fresh install and upgrade on the exact ChatGPT-only package. | ChatGPT only (target 0.2.3, provisional) |
| Optional corrective Store release | Resolve a confirmed field issue, then requalify affected compatibility and upgrade cases. Skip if no separate correction is needed. | ChatGPT only (0.2.3.x) |
| Combined Store release | Complete all mandatory rows on one v3-capable package, including ChatGPT parity. Test direct upgrades from the previous v2 line, deferred migration and an active v3 Vault. | ChatGPT + Claude + Gemini + Grok (target 0.3.0, provisional) |

Architecture work and adapter discovery may overlap. The initial ChatGPT-only release must not wait for full additional-provider functionality. Preserve all released ChatGPT behavior, including automatic monitoring; the maintainer identifies Store 0.2.1.2 as an existing monitoring baseline. Do not waive safety or regression gates. The Chrome Web Store and GitHub Releases serve distinct audiences. Store 0.2.1 rev.2 (0.2.1.2) is the last single-provider legacy production build, as confirmed by the maintainer; GitHub v0.2.0.29 is the separately published stable developer reference. Version numbers need not advance in lockstep. Retain the exact source/build provenance for each channel; the historical 0.2.1.2 development note alone does not establish Store artifact identity.

A separately accepted snapshot at 12.12 may be published on GitHub with immutable source and tag, reproducible artifact, scoped regression, authenticated test evidence and known limitations. Keep Claude in development/QA scope. Do not submit a development snapshot to the Store. For existing v2 archives, activation requires explicit choice after verified migration. Existing users may defer. An isolated v3 development implementation grants no authority to migrate.

One source tree, explicit build/composition profiles: development/QA may include Claude and independently hardened Gemini/Grok prototypes; production ChatGPT-only includes only ChatGPT descriptor, provider modules, hosts, content scripts, routes and UI. Multi-provider production includes the four accepted providers only. No hidden enabled adapters, extra host permissions or remote code. Test actual package contents, load order, manifest, provider allowlist, registry, permission footprint and runtime dependency closure. Release builds must reproduce from exact committed source and include documented package evidence. Existing source and tags remain immutable where previously released.

## 2. Multi-provider Minimum Capability Baseline (MMCB)

Every row is mandatory for each additional provider. The same shared mechanisms must be used; provider-specific data and optional features may differ. The baseline applies to authenticated user-accessible content within documented supported scopes; do not claim inaccessible data is captured. Empty inventory or unsupported plans cannot substitute for positive test fixtures. Tests must distinguish actual absence, access denial, unknown, incomplete and intentionally excluded content.

| Requirement | Contract mapping (existing IDs) | Authenticated acceptance evidence |
| --- | --- | --- |
| Account/workspace identity | identity.session | Stable verified scoped identity; account switch, sign-out, same display names and cross-provider equal IDs cannot mix data. Reject anonymous/unverified sessions for archival. |
| Current prompts | conversation.current, conversation.read | Capture all observed user prompts of selected open branch, including unanswered and attachment-only turns, preserving order and IDs. |
| Current responses | conversation.current, conversation.read, export.current | Capture completed responses with supported formatting, code, tables, links/citations and source TeX; no silently dropped messages, branch ambiguity or partial response declared complete. |
| Native response documents | resources.native_documents where applicable | Preserve accessible substantive side-document/Canvas/Artifact/Deep Research or extended-response body when it constitutes the response, not merely a link. Preserve provenance, source math and observed revisions; if incomplete, report and protect prior archive. |
| Library inventory | inventory.resources | Enumerate supported generated image and standard document categories; verify pagination, duplicates, provenance and coverage independently of transfer. |
| Generated images | resources.originals | Read actual obtainable generated image bytes from the provider, identify MIME/size/hash, associate with conversation or catalog when known; test an original rather than a thumbnail or URL alone. |
| Standard documents | resources.originals | Read actual obtainable standard document bytes (e.g. PDF, DOCX, TXT, MD, CSV as exposed); verify MIME/size/hash and provenance; do not substitute a conversion or metadata-only record for an original. |
| User personalization | configuration.account | Read explicit user-authored account instructions and supported explicit settings; preserve prior valid snapshot on incomplete/failed reads. No Memory, Memory summary, inferred profile, hidden reasoning, credentials, or bulk connected-account content. |
| **Automatic background monitoring** | monitor.chats, conversation.read, export.vault | Opt-in durable detection and automatic archival of new/completed turns in enrolled current/active chats while the panel is closed and browser/authenticated access remain available. No manual export or refresh required. At least one declared scope and enrollment mode; verify subsequent turns, deduplication, stop/pause/resume, retry/rate limit, worker/browser restart, scope switch, permission loss/recovery, safe settlement and incomplete-capture protection. Provider-specific detection may use verified events or polling; never use separate schedulers. |
| Common CSD and Vault v3 | export.current, export.vault, vault.integrity | Same normalized CSD, standalone offline read/render, verified transactional v3 write/update, safe retry/recovery, no regression or overwrite of more complete/locally edited content; redacted reports distinguish capture/transfer/delivery. |

Automatic monitoring is mandatory functionality, not mandatory user activation: opt-in, scoped, disable/pause respected, no background data access after revocation. Baseline does not require full historical workspace enrollment or automatic download of all Library originals; existing released ChatGPT monitoring modes and Library metadata/Project Source behavior must be preserved. Background monitoring of additional resource categories and personalization refresh beyond the chat minimum may be qualified separately. Historical chat inventory, bulk exports, Projects/Notebooks and Sources, all branches, visible Thinking, Skills, Work/Cowork/Tasks, schedules, advanced media and connectors are additional scope unless needed to preserve the substantive Current response or minimum monitoring.

## 3. Qualification matrix

Record per row and per provider for the exact build, supported account/plan and scope: PASS / FAIL / BLOCKED / NOT TESTED; include sanitized fixture/test IDs, authenticated UAT date, CSD/Vault evidence, observed coverage, known exclusions and reviewer acceptance. All cells start NOT TESTED for this new production gate. This is not a downgrade of earlier bounded development evidence.

| Mandatory row | ChatGPT regression | Claude | Gemini | Grok |
| --- | --- | --- | --- | --- |
| Identity | NOT TESTED | NOT TESTED | NOT TESTED | NOT TESTED |
| Current prompts | NOT TESTED | NOT TESTED | NOT TESTED | NOT TESTED |
| Current responses | NOT TESTED | NOT TESTED | NOT TESTED | NOT TESTED |
| Native response documents | NOT TESTED | NOT TESTED | NOT TESTED | NOT TESTED |
| Library inventory | NOT TESTED | NOT TESTED | NOT TESTED | NOT TESTED |
| Generated image originals | NOT TESTED | NOT TESTED | NOT TESTED | NOT TESTED |
| Standard document originals | NOT TESTED | NOT TESTED | NOT TESTED | NOT TESTED |
| Personalization | NOT TESTED | NOT TESTED | NOT TESTED | NOT TESTED |
| Automatic background monitoring | NOT TESTED | NOT TESTED | NOT TESTED | NOT TESTED |
| CSD/Vault v3 | NOT TESTED | NOT TESTED | NOT TESTED | NOT TESTED |

A single FAIL, BLOCKED or NOT TESTED on mandatory scope prevents four-provider promotion. A partial response, synthetic fixture, UI screenshot or catalog entry is insufficient proof of authenticated support. Test exact packages on disposable Vaults, identity switches, independent workspaces/roots, simultaneous provider operation, read-only access and pre/post Integrity checks. Verify source byte and record hashes, duplicate and partial data handling, no cross-scope writes, safe restart/cancel/recovery and privacy exclusions. The ChatGPT-only package has the separate full released-feature parity and v3 migration gates; it need not wait for the other columns.

## 4. Independent adapter research and integration

| Provider | First research/implementation priorities (not support claims) |
| --- | --- |
| Claude | Retain working development adapter; qualify complete Current/Artifacts, original generated images and standard documents, Library inventory, account personalization and common background monitoring; resolve known resource downgrade/identity issues with evidence. |
| Gemini | Harden RES-0005B/C prototype: account/route isolation, no lost prompts, honest pagination/completeness. Native documents including Deep Research/Extended Response and LaTeX (RPC preferred; DOM fallback explicitly partial where necessary), Library images/documents, Instructions for Gemini, verified monitoring. Research Notebooks/Sources and shared Gemini Notebook identity; Skills supersede Gems for observed current interfaces, legacy availability varies. |
| Grok | Harden RES-0006/B prototype: graph/body completeness, active-branch verification, temporary-chat policy, pagination and scope. Qualify cards/native content, assets/file originals and configuration, then common monitoring. Full graph, visible thinking, Projects and advanced media separately. |

Run research in parallel and integrate sequentially. Review stale patches against the accepted core. Use only declared operations through Provider Contract / Registry. If CAE lacks an operation, stop the dependent integration, correct shared modules and existing adapters, retire the bypass, then verify them before resuming. Keep provider-side restrictions explicit and independent of CAE contract gaps. Return sanitized evidence, scope, coverage and negative cases without private text, IDs or credentials. Verify real behavior before promotion. Preserve user-visible content only and never execute archived code.

## 5. Release procedure

Follow [RELEASING.md](../../RELEASING.md), including exact build and source commit, package verification, CI, authenticated UAT, documented regression differences and explicit maintainer acceptance. Update public README, permissions/privacy and Store claims to match the accepted package only. The architecture and qualification documents may evolve without allocation of manifest version numbers; no Store promotion, migration activation or provider host expansion is authorized by this document alone.
