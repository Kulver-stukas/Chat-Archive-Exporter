# CAE delivery plan through Vault v3 and the four-provider Chrome Web Store release

**12 December 2026 · Engineering sequence agreed with the maintainer.** This plan brings canonical CSD storage into development before common monitoring. Users keep their current Vault until they explicitly activate a verified migration. The Store receives a ChatGPT-only package first, then one jointly qualified package for ChatGPT, Claude, Gemini and Grok.

The [architecture roadmap](0.2.2-architecture-completion-roadmap.md) defines the boundaries. This document orders the work and the [backlog](../../TODO_v0.2.md) tracks it. The [release requirements and provider matrix](multi-provider-release-qualification.md) govern promotion. Version labels below are targets. Allocate actual manifest versions at build time. This plan records no release approval, schema activation or permission change.

## Decision and sequence

| Order | Work and exit decision | Where it runs |
| --- | --- | --- |
| [12.10–12.12](#finish-capture-and-jobs) | Finish preservation, recovery and durable delivery. Decide separately on the optional GitHub developer baseline. | Existing development profile, Vault v2 |
| [12.13](#provider-contract) | Remove provider bypasses in both directions. Prove a minimal registered adapter works without storage. | ChatGPT, Claude, isolated test adapter |
| [12.14](#storage-contract) | Route every archive operation through Storage Contract / Registry. Isolate Markdown persistence. | Vault v2 and an independent test implementation |
| [12.15](#canonical-storage) | Save, reopen, update and recover canonical CSD records. Rebuild derived indexes offline. | Separate test Vault v3, v2 regression |
| [12.16 and 12.17](#two-adapter-trials) | Integrate Gemini, freeze the shared implementation, then integrate Grok. Measure which files changed. | Development and QA only |
| [13–15](#common-services-and-validation) | Complete common monitoring, UI and independent substitution tests. Decide on architecture acceptance. | Both storage versions and supported provider scopes |
| [Migration](#migration-and-activation) | Assess v2, stage v3 separately, reconcile, rehearse activation and rollback. | Disposable copies first, then the qualified migration assistant |
| [0.2.3](#store-releases) | Qualify and publish the ChatGPT-only package. Observe upgrades and handle corrections. | Chrome Web Store, existing listing |
| [0.3.0](#four-provider-qualification) | Verify all ten mandatory rows for each provider on the same package and repeat the migration routes. | Chrome Web Store, same listing |

The previous schedule put all of #26 after rev.15. Its storage implementation and independent Vault reader now belong to 12.15. Migration design and fixtures start there too. User migration, switching write authority and the production upgrade decision remain after rev.15. The optional GitHub release belongs to the **original capture and jobs milestone at 12.12**, even though further work uses 12.x labels.

## Starting evidence

The planning baseline is development branch `dev/v0.2.2-rev9-capability-contract` at `c4c75a78`. Runtime **0.2.2.47 / rev.12.10** is a candidate. The [QA-0025 review](QA-0025-Results-Review.md) records 189/189 native suites and package and worker checks at `e95d1b1c`. It also distinguishes the observed installed version from exact package provenance. [QA-0025A](QA-0025A-Targeted-Rev1210-Acceptance.md) remains the targeted follow-up. Neither rev.12.10 nor the capture milestone has been accepted in this baseline.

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

Use the [audit action plan](0.2.2-audit-action-plan.md) and [validation matrix](0.2.2-audit-validation-matrix.md) for case definitions. Keep validated results and recheck changed paths. Preserve the open rev.9–11 obligations in the [parity ledger](0.2.3-capability-parity-ledger.md).

| Revision | Implementation and evidence | Exit conditions |
| --- | --- | --- |
| **12.10** · #9, #40, #42–45 | Finish QA-0025A. Inspect changed branches, ChatGPT append, coverage, actual queue progress, drained interval, durable settings, restart and remaining keyboard, layout and selection cases. | An unordered replacement preserves A and reports conflict. A proven newer non-prefix B has an indexed, byte-verified predecessor before publication. Unknown coverage stays unknown. Repeated equivalent observations cause no extra payload writes. Runtime counters alone cause zero portable settings writes. |
| **12.11** · #7, #26, #42, #46–48 | Separate recovery state, committed evidence and retained history. Inventory every growing stream and its readers. Extract scoped receipt reconciliation into one typed, localizable command. Exercise direct indexed Integrity, dense and sparse 38,000-record fixtures and interrupted maintenance. | Verify A5, SJ-03–08, DC-08 and old readers. Record files inspected, physical writes, bytes, elapsed time and bounded work per pass. Startup and normal verification can find current evidence without replaying the full history. No unique, referenced or unresolved evidence is retired. |
| **12.12** · #5, #21, #24, #29–30, #37–38, #43 | One durable job for two chats, an available original and configuration. Exercise manual, sync, snapshot and catalog paths, selection, progress, browser delivery, cancellation, retry and restart. Keep one owner for each logical workload. | Verify remaining RR-03/05/06 and DC-05, scope changes, old checkpoints and resource-only retry. A job retains its selection and destination. Progress survives panel closure. Acknowledgement requires the matching browser transfer or checked Vault receipt. Retrying an original cannot weaken verified dialogue. |

**Open items.** Retain [journal v1](../specifications/vault-service-journal-v1.md) until a reviewed retention or packing change replaces it. Record the decision and replacement tests in #42 and #26. Do not repeat the successful nonempty-queue interval as evidence for a drained queue. Continue RES-0006A for Claude #40 separately. Distinguish the literal replacement control from missing live Artifact content. Mark the latter as a limitation until source and fidelity are verified. It remains relevant to four-provider qualification.

**12.12 review.** Reconcile A1–A4, recovery, coverage, scale, delivery and the outstanding parity cases against the exact integrated candidate. Unexplained loss, cross-scope access, unproven replacement protection or an unqualified enabled recovery path blocks acceptance. After maintainer acceptance a GitHub-only developer snapshot may be published under [RELEASING](../../RELEASING.md). It carries no Store version change. Its publication is optional.

## Provider contract

**12.13 · #5, #31, #43, #47, #48.** Start with [Provider Contract](../../contracts/provider.js), [Registry](../../providers/registry.js) and the [capability specification](../specifications/provider-capability-contract-v1.md). Change existing adapters before adding Gemini.

| Step | Work | Proof |
| --- | --- | --- |
| 12.13.1 | Inventory provider globals, job/storage profiles, worker, bootstrap, content bridge, panel, popup, Options and background bindings. Map each access to a declared operation or composition responsibility. | A dependency test rejects a direct import, global lookup, undeclared operation, cross-adapter call or provider-name dispatch in shared behavior. Test a deliberate violation. |
| 12.13.2 | Validate identity in the provider boundary. Let the common job obtain rendering, delivery and storage independently. Schedule journal work only for an available backend with that operation. Remove the mandatory Writer lookup in `worker.js` and storage-based account test in `lib/manual-jobs.js` for Download. | With no storage profile, no Writer and no folder, a fixture passes worker startup, Current, CSD and a real packaged download. Vault and monitoring stay unavailable. A wrong or switched account is rejected. |
| 12.13.3 | Separate current-conversation resource evidence from full Library discovery. Version the capability or scope mapping and validate hooks, provenance and readiness. Supply compatibility mapping for existing declarations. | An attachment can be verified under its message without advertising a Library. A catalog without byte access cannot claim originals. A preview, an HTML error or an unverified redirect never counts as original bytes. |
| 12.13.4 | Move existing provider calls onto the same contract. Check passive startup, active request, retry, cancellation, partial data, storage disabled and revoked access. | ChatGPT and Claude retain accepted actions. A novel descriptor works without a controller change. Unregistered operations and missing or stale identities fail closed. |

Adapters may use their own provider's API or visible page DOM to observe data. They return typed observations, identities, content, locators, evidence and errors. They cannot manipulate CAE UI, select a destination, create a Writer or renderer, schedule jobs or call another adapter. Shared code cannot reach around the Registry to read private adapter state. An adapter-specific protocol translator stays inside the adapter.

## Storage contract

**12.14 · #5, #7, #26, #31, #39, #42, #47.** Extend the [Storage and Writer contract](../specifications/storage-writer-contract-v1.md) and [existing per-conversation port](../../lib/archive-storage-port.js). Reuse the common Writer Coordinator. Registry selection is explicit for an opened root. Reject an unknown schema or incompatible writer before mutation.

| Step | Remove the current dependency | Required behavior |
| --- | --- | --- |
| 12.14.1 | Map direct v2 calls in manual jobs, workspace snapshots, sync, Library, settings, Activity, Integrity, Trash, repair and migration. Identify every loader and the owner of every stored field. | Publish a call-site ledger with logical operation, scope, read/write set, expected revision, recovery path, replacement and retirement test. |
| 12.14.2 | Replace caller-selected `vaultV2(...)`, path building, Markdown header parsing, rendered-text comparisons and direct index writes. Keep v2 details in its backend and narrow legacy readers. | Common services request committed records, scope, coverage, revisions, assets and lifecycle by logical ID. v2 may return legacy text with explicit provenance and unknown semantic fields. It must not synthesize a complete historical CSD. |
| 12.14.3 | Move queue replay, conflicts, Trash/restore, registry, verification and repair to typed commands. Separate provider revision, verified content, observed completeness, placement and local integrity. | Common code can enumerate, prepare, conditionally commit, recover and verify without a physical path. Test different names and layouts, aliases of one folder, two roots, same-scope contention and independent workspaces. |
| 12.14.4 | Run two real-adapter fixtures on v2 and an independently implemented backend. Inject index and payload failures, stale expected revisions and restart. | All four combinations preserve equivalent outcomes within declared capabilities. Changing only storage requires no UI, job or provider logic change. Keep read/import support for old settings, jobs and v1/v2 archives. |

Common renderers may produce Markdown and providers may supply Markdown source. The forbidden dependency is treating that rendering as the shared record of identity, revision or completeness. The v2 backend still protects edited Markdown according to #39. A provider adapter cannot decide the on-disk layout.

## Canonical storage

**12.15 · #7, #26, #31, #39, #42–44.** Implement v3 in a separate disposable root selected by the development profile. Keep v2 authoritative for existing users. No automatic mirror, background conversion, reuse of a test root as production or simultaneous writes to two authoritative archives.

### Record ownership

| Data | Authority and representation | Check on reopen |
| --- | --- | --- |
| Conversation | Versioned Vault record containing the provider CSD, logical ID, branch, revision, capture policy, coverage and provenance. CSD and Vault schema versions evolve independently. | Preserve message order, unanswered and attachment-only turns, stable anchors, repeated relations, visible tool activity, source TeX and native document revisions. A selection or incomplete preview cannot replace a full revision. |
| Local revisions and annotations | Editor-owned fields or separate linked records, bound to stable objects and a base revision. Only a coordinated local edit may change them. | A provider refresh preserves them. Ambiguous targets remain unresolved. Portable exports omit local-only material unless requested. No editor UI required. |
| Originals | Verified binary companions with typed descriptors, ownership, MIME, length, digest, representation and placement. | Check the bytes and links independently. Distinguish references, inventory coverage, extracted versions, previews and original transfers. Reuse an original only after matching evidence. |
| Workspace data | Typed project, container, instruction, source inventory, configuration, Library and lifecycle records. | Preserve supported personalization, pasted material and accessible originals with explicit availability. Preserve metadata when access is incomplete. Never infer deletion from a partial inventory. |
| Coordination and views | Checked commit evidence lives outside the record it verifies. Derived indexes, Markdown for Obsidian, HTML and search views can be regenerated. | Rebuild derived views from committed content. Preserve edited or untracked exports separately. Changing language, formatting or a view cannot change the archived conversation. |

### Implementation order

1. **12.15.1 · Schema and fixtures.** Specify the envelope, forward/legacy handling, size limits, identifiers, reference closure, coverage and compatibility table. Use the existing [semantic schema](../specifications/csd-semantic-v2.schema.json). Separate provider semantic hash, whole-file byte hash and resource digests. Repeat the two-observation-ID test after discarding all runtime state.
2. **12.15.2 · Checked writes.** Prepare immutable candidate bytes and verified assets. Acquire the scoped guard, recheck root, owner and predecessor. Publish a recoverable generation and receipt in documented order. Verify the committed bytes and references before reporting success. Readers see a verified generation or an explicit unresolved state. Exercise interruption at every boundary, duplicate receipt, disk-full, lost permission, contention and a changed predecessor.
3. **12.15.3 · Updates and repair.** Confirm identical recapture is a no-op, later verified append is safe and a conflicting sibling is retained separately. Preserve prior content before a justified non-prefix replacement. A weaker observation cannot downgrade stronger evidence. Test capture racing a local update. A legitimate annotation changes byte integrity without changing the provider semantic hash. Uncommitted external edits, including valid JSON with changed whitespace, are integrity errors. Preserve the suspect bytes and require explicit checked recovery.
4. **12.15.4 · Independent reader.** Extend the [portable reader](../../tools/csd-reader.js) or supply an independent Vault reader. From a copied root without Chrome or a provider session, enumerate committed records, verify revisions and assets, resolve references, reconstruct disposable indexes and render Markdown/HTML. Report corruption and unsupported versions. An index rebuild cannot legitimize an uncommitted file.
5. **12.15.5 · Compatibility rehearsal.** Run the same manual and background observations through v2 and isolated v3 on ChatGPT and Claude. Compare logical outcomes and list v2-only losses. Verify cold reopen, bounded journals, indexed Integrity, recovery, storage growth, bytes rewritten and elapsed time on small and large workspaces. Capture a migration assessment fixture for every exception class below.

**Exit.** Remove all browser state in a test copy and recover the same verified semantic identities, asset hashes, relations and lifecycle decisions offline. Demonstrate that switching back to the untouched v2 test root leaves its bytes intact. An in-memory JSON map or export-only round trip cannot certify this stage.

## Two adapter trials

Research both providers in parallel. Integrate sequentially in one codebase using the development profile. Do not apply both historical prototype patches wholesale. Keep their provider-specific observations and sanitized fixtures. Build the first integration against the accepted contracts.

| Gate | Required trial | Cases that must fail safely |
| --- | --- | --- |
| **12.16 · Gemini** | Prove identity, selected open conversation, all observed prompts and answers, CSD and Download without Vault. Then verify uploaded and generated image handling independently. Write via the common service to isolated v3. | Account route changes while bootstrap data is stale, unsupported answer shape after a valid prompt, unanswered prompt, malformed or repeated page, inaccessible image, preview-only bytes. Never mix accounts or report missing data as complete. |
| **12.17 · Grok** | Record the accepted common commit after Gemini. Repeat the same scopes on that base. Preserve response ancestry and the demonstrably selected branch, then exercise the common image and archive paths. | More server nodes than visible turns, an ID that identifies a response without proving the active leaf, a missing parent/body, cycle, branch switch during read or temporary chat. Preserve uncertainty and the prior archive. |

For each provider keep three results separate — **text → CSD → Download**, **message → verified image bytes**, **CSD and companions → v3 → cold read**. Test both successful and unavailable resources. The text path must work without Library, monitoring or a chosen Vault. Inactive capabilities must not create broken controls or background calls.

Compare each integration with its base. The expected diff contains the provider directory, declaration, registration/build allowlist, necessary host wiring, fixtures and tests. Count and review changes outside these areas. For an existing capability the target is **zero changes to shared behavior**. A common defect invokes the stop rule, then a new fixed base and a repeat of the trials. Preserve the first failed comparison.

Full provider qualification is later. Record unavailable live evidence separately from contract failures. A provider-side restriction can limit development scope while ChatGPT work continues. It cannot count as a positive trial or qualify a mandatory feature. Keep Gemini and Grok v2 support conditional on the existing contract. Do not add a special v2 path for either.

## Common services and validation

The [UX and engineering checks](0.2.2-audit-validation-matrix.md) stay in force. Test shared behavior against equal capabilities and make missing capabilities explicit.

| Revision | Work | Evidence required to retire the old path |
| --- | --- | --- |
| **13.1 · Monitoring** | One scheduler, enrollment, event/polling input, settlement, retry, cooldown and cancellation. Move durable queues and history with versioned readers. Separate conversation, source, catalog and original policies. | With the panel closed, capture a later turn exactly once. Pause, resume, revoke access, switch scope, restart the worker and retry. No duplicate scheduler, lost accepted task or orphaned claim. Preserve ChatGPT active/workspace behavior. |
| **13.2 · Lifecycle and settings** | Apply popup drafts together. Preserve immediate panel Library settings and staged chat settings. Use common commands for reconciliation, deletion evidence, Trash and restore. Keep #39 scoped to v2. | No false deletion from a partial inventory. A reused ID in another workspace is unaffected. Closing a draft discards staged changes. Destructive actions revalidate the scoped plan and consent. |
| **13.3 · Activity** | One correlated operation feed for popup, panel, widget, badge, history and diagnostics. Separate user action from wait, retry and historical failure. | A saved partial result identifies what is missing and how to retry. Old failures cannot latch a current intervention indicator. Reports remain bounded and redact private details. |
| **14.1 · Shell and services** | Give each region one owner. Migrate Monitor, Tools, Integrity, maintenance and recovery. Consume typed commands and view data. | Remove legacy UI dispatch after route parity. Opening sections in different orders gives the same geometry. Ordinary work shows action, progress and outcome. Technical IDs and receipts stay in details. |
| **14.2 · Operational views** | Unify Current, Chats, Files, Configuration, Trash and migration navigation. Reuse section definitions and capability checks. Keep filters, focus, selection and destination within the originating scope. | One action for a ready current-chat download or connected Vault save. Measure bulk and selective routes against UX-02. One command per gesture. No forced jump to Monitor. Hidden selections and partial scope remain visible. |
| **14.3 · Settings and languages** | Provide contextual export settings, Apply/Cancel/Back and catalog-driven labels, plurals, errors, accessible names and tooltips. | Default and expanded test languages run from the package. Verify widths down to 320 CSS px, long titles, zoom, keyboard navigation and a removed/reordered section. Back cannot start an export. No new language branch in business logic. |
| **15 · Independent review** | Freeze the integrated candidate. Audit dependencies, the parity ledger and the installable builds. Repeat with a novel provider ID and independently implemented storage layout. | A provider change requires no service or UI change. A backend change requires no provider or UI change. Test real supported scopes, cold starts, fault recovery, mixed versions, original hashes, lifecycle and rollback. Record unresolved product-only gaps separately. |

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

**#26, #7, #27, #39, #42–44 · implement the assessment and recovery fixtures early. Qualify the user path after rev.15.** A fresh install can create an empty v3 Vault. Existing v2 users may defer and continue supported v2 workflows. An extension update, reconnect, opening Options or discovering an older archive must never start conversion. A v1 source follows the already supported import route on a separate copy before v2 assessment. Do not silently chain conversions.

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
- **Markdown only.** Retain exact source material and provenance. Represent locally recovered content with explicit limitations. Do not infer branch history, missing object IDs, delivery evidence or native revisions. A later authorized provider capture remains a separate observation.
- **Local edits and unknown files.** Preserve separately with hashes and origin. Never relabel edited text as a provider response. A collision, unknown owner or ambiguous alias goes to review. Derived Markdown for Obsidian is optional, reproducible and safe against overwriting user edits.
- **Unavailable or deleted remote content.** Preserve the available local record, coverage and lifecycle state. A failed re-fetch cannot erase it. Do not require a live account just to verify local bytes.
- **Unsupported provider or mixed workspace.** Leave excluded branches intact. A ChatGPT-only package cannot claim a whole multi-provider root migrated or rewrite another provider's data. Require a verified independent scope or defer the migration.

### Recovery and rollback

1. **Before activation** retain the v2 binding. An interrupted or cancelled run can resume from verified staged checkpoints or be abandoned without changing v2.
2. **During activation** recover the last verified binding from the transition record. If the committed target cannot be established, disable writes for that scope and offer read-only diagnostics. Never choose by folder timestamp.
3. **After activation, before any v3-only changes** pause, verify that v2 is unchanged and the target has no unique writes, then explicitly rebind to it if requested. Keep the v3 copy.
4. **After v3-only changes** preserve the newer generation and all local annotations. Produce a delta inventory and recover forward on v3. A rollback to an older snapshot requires an explicit reconciliation decision and a retained copy of every v3-only record. A binary downgrade cannot reconstruct that data.
5. **Legacy retirement** is a separately scoped future operation. Migration, update and rollback never purge the source or remove unrelated files.

**Rehearsal evidence.** On disposable copies cover a clean workspace, multiple roots and providers, repeated IDs, renamed projects, large originals, edited Markdown, unavailable files, duplicate backups, unresolved receipts, bad checksums, insufficient space, revoked permission, a second writer and restart at every transition. Include a post-activation edit and a new capture before rollback. Publish aggregate counts, hashes of synthetic fixtures, bytes reused and fetched, time, peak additional space and remaining exceptions. For each inclusion set, every source item has exactly one disposition and every committed target has provenance. Any unexplained difference blocks promotion.

## Store releases

The [release procedure](../../RELEASING.md) owns immutable publication records. Store **0.2.1.2** is the maintainer-confirmed legacy baseline. GitHub **v0.2.0.29** is a separate historical reference. Preserve both. The following order separates migration defects from changes in provider access.

| Target | User-visible scope | Go / hold decision |
| --- | --- | --- |
| **0.2.2 development** | Optional GitHub snapshot at 12.12. Subsequent experimental builds stay in development. | No Store submission from this line. Never include a test adapter in a production package. |
| **0.2.3 · intermediate Store release** | ChatGPT only. Existing workflows, optional migration, v3 for new archives, offline reading and Markdown export. A user who defers migration retains supported v2 functionality. | Require rev.15 acceptance, M0–M5, fresh install, upgrade from the released v2 line, defer/resume, supported imports, closed-panel monitoring, Library and Project Source parity. Package contains no Claude, Gemini or Grok runtime, routes, scripts or host access. |
| **0.2.3.x · optional corrective release** | Same ChatGPT-only profile. Ship separately if field evidence requires a compatibility, recovery, migration, performance or usability correction before expansion. | Reproduce on a disposable case, fix the shared path, verify all affected upgrade states and rerun package gates. Skip if no corrective release is justified. Never defer an archive-integrity defect to the provider launch. |
| **0.3.0 · four-provider Store release** | ChatGPT, Claude, Gemini and Grok, each with declared scope and optional features. Preserve existing archives and provider preferences. | Require the full matrix below, verified upgrade from both deferred v2 and active v3, and a direct upgrade from the legacy Store baseline for users who skipped 0.2.3. No public two- or three-provider interim build. |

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
| Developer | Finish the 12.10 follow-up, prepare 12.11 scale fixtures and 12.12 job tests. Turn the two characterization experiments into permanent controls. | Reviewed changes per revision, contract tests, old/new path ledger, redacted failure evidence, reproducible profile builds and exact release record. |
| Researcher | Continue Claude RES-0006A. Gather separate Gemini and Grok evidence for identity, response structure, branches, bytes and availability. | Sanitized examples with expected typed results and counterexamples. Label observed, inferred and unavailable data. Supply evidence for each mandatory row before qualification. |
| Tester | Continue QA-0025A without repeating completed cells. Prepare controlled datasets for recovery, migration and scoped permissions. | Targeted reports by operation, provider, storage and observed version. Maintain the migration disposition ledger and release matrix independently of the implementation report. |
| Maintainer | Decide disputed product policies and optional release scope when evidence is ready. | Separate acceptance records for the developer snapshot if wanted, architecture, migration, ChatGPT-only publication and four-provider publication. |

**Open decisions with deadlines.** Resolve journal retention and automatic packing before changing the 12.11 policy. Set the default for derived Markdown, storage overhead targets and exception presentation before freezing the migration assistant. Confirm the widget close behavior, one-off selection lifetime and Vault success navigation before 14.3. Resolve any mandatory provider gap before 0.3.0. Until a decision changes them, retain existing settings, user files, release requirements and conservative conflict behavior.
