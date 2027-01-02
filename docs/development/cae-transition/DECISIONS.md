# CAE · Transition decisions

Accepted 26 December 2026 · [Current work](STATUS.md) · [Plan](../0.2.2-architecture-completion-roadmap.md) · [Backlog](../../../TODO_v0.2.md)

## D01 · Development line and scope

Develop on `dev/v0.2.2-rev9-capability-contract` from **0.2.2.88** at `79b98a6d05369aed944b1f0388788536b626a3b1`. Keep that commit immutable for comparison. Retain the Standalone experiments on their branches at cc4260b and b5bf764. Reuse proven components and tests selectively. Neither experiment defines the minimum product. Pause the proposed rev.3 and the screen-based build schedule. No new build number, automatic downgrade, Store submission or extension replacement follows from this decision.

The 24 December plan expected working integration before removal of v2. The 25 December plan made a small Current-only composition acceptable for the first experiment. Its test results stand within that scope. The product criterion is now preservation of complete user operations. This decision supersedes delivery sequences in both sets of documents, including separate Standalone acceptance and mandatory legacy import.

## D02 · Stage A inventory (completed at A.4)

Inventory existing behavior, conditions, provider differences and dependencies. Include incomplete paths and resolved defects together with the tests that preserve the fix. Classify product capability, experimental path, regression and new request separately. Start with [the register](INVENTORY.md). A declaration, a button, a loaded script and a successful disk check establish different facts.

## D03 · Stage B changes responsibility only

No features, redesign, provider expansion, new storage modes or v2 improvements. Preserve .88 commands, output, selection and restrictions. UI components submit commands and render structured results. Browser adapters perform browser actions that require a gesture. Application controllers validate scope, policy and transitions and own job lifetimes. Provider adapters expose API observations and capabilities. They do not decide what to schedule, write or display. Local state and access remain scoped to the verified provider, account, workspace and root. Text and localization must not decide control flow.

Use existing components through contracts. Demonstrate the same caller with a substituted provider or storage port. Download must work without a writable Vault. A partial export cannot silently replace a complete archive. Keep explicit manual action separate from future automatic eligibility.

Where extracting a path would require reimplementing v2, mark it **RETIRE IN C** in the register and at its source when B touches it. Give the entry point, callers, dependency, failed or impractical extraction, responsible module, replacement, preserved behavior, regression test and deletion check. Leave the existing route usable until replaced. No second long-lived control path.

## D04 · Stage C switches all archive operations to CSD/v3

Switch ordinary operations to a fully functional CSD/Working Vault v3 runtime. Use the existing user commands for connection, Current, Chats, file operations, projects, configuration, background tasks, recovery and maintenance. No dual writing, parallel v3 controls, selectable v2 backend or fallback. Do not require indexed v2 for new capture. Share capture and publication semantics for equivalent selections. Browser download remains independent.

Protect current capabilities including original bytes and relationships, exclusions, revision history, scoped claims, retry deadlines, change observation, cooldown and recovery. Reconcile accepted work against its original physical root. Never silently retarget it. Distinguish an accepted job, a verified receipt and a browser download handoff. Keep account/project Memory, credentials and private tool traces outside collection.

Prove fresh-root population by background archiving from the providers. Use a known eligible inventory and compare independent readback of identities, revisions, relevant bytes and links. Verify exclusions and an unchanged cycle. Track unavailable or changed upstream objects separately. A new scan cannot reproduce provider-deleted data, unique local edits or all historic versions. For the test transition there is no dependency on retaining a working v2 or migrating its data. This decision does not authorize deletion of unrelated archives.

The former D is the **exit of C**. Remove active v2 registrations, compatibility jobs, dual indexes, legacy-only commands, duplicate test controls and stale package dependencies. Check registered commands, import graph, startup, alarms and actual ZIP. Prove zero v2 writes, fresh installation and an existing test profile without automatic legacy attachment. Keep optional legacy research outside the normal build. No separate Standalone release gate.

## D05 · Test authority and evidence

Use dedicated test accounts, browser profiles and directories. Create and edit test chats, add and remove test attachments, archive, delete, restore, disconnect, interrupt writes and rebuild disposable test roots when the scenario requires it. Do not impose a blanket read-only rule or require repeated approval for routine fixture changes within that scope. Keep unrelated production accounts, real archives and unscoped deletion outside tests. Retain anonymized counts, operation outcomes and checksums where useful. Do not publish conversations, identifiers, absolute user paths, cookies or raw traces.

Reuse earlier QA, RES, HUM and regression evidence. Request live work for a specific unresolved condition with an observable result. A simulated directory or OPFS cannot qualify native folder grants. Do not infer background readiness from worker status alone. Preserve evidence of failures and blocked cases.

## D06 · After C

Resume Readable Vault as a separately regenerable, optional read-only Markdown/HTML projection of canonical records. Preserve its present code, cases and requirements in A–C. Defer new projection and visual work until C passes. Apply the agreed UX direction to stable controllers, retaining selection and accessible actions. Review compact lists, Current, Chats, Library, Configuration, Monitor, Widget, Settings, Tools, Trash, languages, keyboard and scaling. No duplicate v3 workflow. Independent legacy recovery #72 is an optional later decision for demonstrated gaps.

## D07 · Publication at every step

Each increment includes a local deliverable and a repository update. Update STATUS, the rolling decision log, roadmap, TODO, affected issues, evidence, open risks and the next action together. Record the source commit, test method, coverage limits and who owns each follow-up. Preserve earlier reasoning and explicitly mark superseded plans. The handoff includes a commit identifier, an issue snapshot and checksums. Do not advance stages merely because a branch, package or screen exists.

## A.2 review note · 26 December 2026

The accepted D01–D07 remain in effect. [Two controlled probes](a2/PROBES.md) used disposable copies. Their selective escalation rule is a recommendation for review. No general field-build schedule, removal or new release has been authorized by this note. Record the release workflow dependency #48 and the holder coverage gap #81 before any retirement.

## A.3 · 26 December 2026 · D02, D03 and D05 clarification

The [selective testing approach](a2/PROBES.md) is accepted. Start with the source, scoped QA/RES/HUM and a relevant test. For unresolved dependencies change one variable in an isolated copy, record the call and outcome, exercise an adjacent operation and restore the control. Never simulate successful completion of omitted work. Request a browser build only when the remaining native or provider condition affects a decision. For #81 use [the unmodified control first](a3/access.md).

Apply the [production relevance test](a3/review.md) before refactoring. Preserve needed behavior, isolate diagnostics, trace breakage for temporary entries and also transfer invariants and tests for obsolete production paths. Classify each shared destination separately. A.4 records the final disposition. B works on controller and transport boundaries without new features or cosmetic duplication.

The consultation's proposed internal order for C is recorded for planning. D04 exit criteria and D07 publication at every step remain in effect. No automatic transport substitution, mandatory new release or premature closure of #81.

## A.4 · 26 December 2026 · Inventory exit and document ownership

The [dispositions](dispositions.csv) and [conditional retirements](retirement.csv) resolve the inventory assignments. The reference and D01–D07 still apply. B1 begins with the current download and save preconditions. B does not implement new provider features. Neither completing A nor a passing reference test certifies C. Keep #81 open pending native evidence.

D07 now uses the existing paths. STATUS holds the current state, the roadmap holds stage order and exit tests, TODO holds active and explicitly deferred work, and [History](HISTORY.md) indexes closed periods by immutable version. Update each affected entry instead of appending complete previous plans. Keep prior evidence and issue provenance. Preserve A.1–A.3 paths as historical references. No new directory per increment. The A.3 planning supplement is superseded. A.4 keeps the existing roadmap heading used by earlier plans and the original TODO filename used by the development package.

## B.1 · 26 December 2026 · D03 and D05 application

Test a changed boundary first with the intact .88 control and the integrated candidate under the same feature set. [QA-0058](QA-0058.md) isolates the command change while preserving real gestures, downloads and worker lifetimes. Use independent test profiles and roots. No disabled-feature build is needed to tell whether these two paths differ. If a specific difference remains unexplained, disable one suspected dependency on a disposable diagnostic copy and repeat the failing case, its adjacent control and the restored case. Do not substitute successful work for an omitted call.

The ordinary Claude snapshot admission now verifies the original transient handle against the worker registration. Existing worker jobs retain their own pins. The .88 compatibility routes remain in scope for R03/R12. No change to the tested release number or the C1 retirement criteria.

## B.2 · 26 December 2026 · D03 and D05 application

Serialize mutations by provider and account. Compare the fields an intent owns. A distinct interval and exclusion can both survive. On stale overlap require a fresh view. A completed policy edit neither requests folder access nor starts monitoring. Keep the currently effective chat and metadata lanes visible when Apply only partly succeeds.

Keep ordinary and tracked checkpoints and alarm identities separate under shared dispatch until C2 demonstrates matching discovery, revision confirmation, recovery and scope isolation. Missing access observations remain unknown. Only a verified write establishes delivery. Never request permission from an alarm.

QA-0058 changed both machine and Chrome patch between A and B. Use the same machine and browser for [QA-0059](QA-0059.md). Compare the original document, new tab and explicit reconnect before assigning a cause. Preserve the original matrix and record repetitions separately. No permission widening, disabled branch, replacement of v2 or release bump.

## B.3 · 27 December 2026 · D03 and D05 application

The provider supplies normalized data and checks exact retrieval against its API. The manual controller fixes the selected project IDs before registering observed projects. The common storage layer constructs the writer. Existing registrations, locks, journal guards, selectors, version numbers and permissions remain in place.

Treat inventory membership, identity, local availability, transfer and verified placement separately. A conflict prevents borrowing an indexed status. A versioned Frame requires the exact publication and occurrence. A finished batch may have pending items. Preserve retry and readback evidence through C3.

Keep the display model separate from comparison keys. Configuration equality includes origin and a digest of allowed identity fields when available. This can create one new generation on first comparison with an older record lacking those fields. Earlier generations are immutable. This does not supply missing source bodies or full Skill definitions. Retain the indexed read path under R07.

QA-0059 is the original A/B/C comparison through B2. Its third installation must remain unchanged. Review the returned observations before defining more field tests. Retain the existing #81 protocol and limits on attribution.

## B.4 · 27 December 2026 · D03, D05 and D07 application

QA-0059 supersedes the pending test state in the B3 note. B1 passed the six blocked repeats. C lost usable access after P1 on two systems. This blocks attributing a cause and accepting active monitoring or unattended operation. Scoped recovery work can proceed without changing prompts, panel closure or alarm ownership. [QA-0060](QA-0060.md) varies panel retention and records acceptance and completion separately.

B4 preserves existing command surfaces. A reviewed mutation belongs to the verified provider, account, root and review context. Cleanup is single-use. Recovery of an exact generation requires confirmation. Retention review grants no deletion authority. The v2 barriers in R08 and legacy placement dependencies remain until their C replacements pass. Review the 34 assigned boundaries, three holds and residual field risks before C1. No .89, release, migration or removal is part of B4.

## B exit and C.1 · 27 December 2026 · D03–D05 application

The [37-row review](b-exit.csv) closes B for architecture. Preliminary QA-0060 supports continuing implementation within the existing typed root. It cannot establish equivalent field behavior. Keep #81 open and obtain controlled observations. The first C1 change replaces the in-memory selected loop with the existing durable controller. Preserve the current branch contract, ordered selections and the original accepted target. Defer ordinary activation until content and recovery parity can be demonstrated. No implicit migration or fallback. A typed path receipt does not claim delivery of original files.

## C.1 · F-88 · 27 December 2026 · D03–D05 and D07

Keep the two explicit Working Vault save actions scoped to dialogue paths. Check only existing direct placements at the receipt revision. Explicit attachment acquisition remains separate until selections, exclusions and retries can be bound to a stable occurrence. A missing placement leaves the path saved. Invalid existing evidence retains the checkpoint for review. Keep prior receipts readable without assigning them retroactive coverage.

Use the test package version name for the build label. Numeric version, Store identity and per-profile permission policy remain fixed. For comparable field evidence, keep one package and installation throughout a series. Report the QA-0060 supplement separately from QA-0060A. The B structural exit stands. No broad deployment or background policy change follows from these observations.

## C.1 · G-88 · 27 December 2026 · D03–D05 and D07

Use the existing manual queue for a separate acquisition on saved selected paths. Current and Chats share the selection check with Library. Explicit file picks can narrow the available set. Do not override exclusions, infer permission from a file name or convert a missing review into select-all. Apply the current upload category, session choices and scoped chat restrictions to this operation. Preserve existing text saves and independent ZIP.

A confirmed batch is bound to specific revisions and occurrences. Check the rule again before transfer and publication. If eligibility changes, preserve prior verified records and require fresh review for outstanding files. A pause retains the original checkpoint. Reuse verified bytes for the same direct placement. A prior-generation alias is insufficient for a new direct receipt.

Run QA-0060B separately from QA-0060A. Keep the .88 numeric version and existing permission profiles. Continue C.1 until native behavior, ordinary command parity and accepted older jobs have been reconciled.

## D08 · C.1 onward · 27 December 2026 · #71

The manual comparison on I-88 is sufficient to continue. D04 remains the target. Deliver three functional increments as specified in the [roadmap](../0.2.2-architecture-completion-roadmap.md). This supersedes plans to wait for broad historical retests, maintain a functional v2 implementation for compatibility or ship a parallel test UI. Preserve earlier negative results and carry unresolved conditions into integrated testing.

J-88 removes repeated experimental menus now. Shared access means a common browser permission and identity contract. During replacement, retain distinct physical bindings and clearly identify the destination. A connected v2 root never authorizes v3. Do not silently retarget a checkpoint. The remaining temporary actions end with their replacement. No new product path may require v2.

The next milestone combines ordinary manual commands, file acquisition, selection, exclusions, progress and recovery on both providers. Schedule QA-0062 then. The native idle and alarm proof belongs to C.2. Legacy archives remain untouched even after C.3 removes support from the build.

## D09 · K-88 integrated manual archive · 27 December 2026 · #26 #78 #79

One ordinary submission captures the complete active path and retrieves eligible direct user uploads. Preserve the approved file selection, exclusions and identity on resume. Enforce the transfer limits per path (10 files, 16 MiB each, 64 MiB total). Keep excluded items distinct from missing or failed bytes. Extracted text, provider-generated content and local substitutes cannot establish an original upload. Retain Review and Fetch for recovery.

Keep original pins on accepted jobs. A v2 repair cannot authorize or resume a v3 write. Unknown backends require review. ZIP stays independent. Empty project shells are outside Chats selection. Existing background, Library and configuration work has its own retirement criteria. The remaining v2 controls cannot be removed while those consumers exist.

## D10 · L-88 · 28 December 2026 · #53 #52 #81

Run only the v3 chat scheduler per provider, with account-scoped enrollment, cooldown and checkpoints. Do not reuse v2 grants. Park v2 chat subscriptions and earlier tracked-only settings for review, without deleting their data or converting accepted work. Connection, focus and widget visibility do not constitute consent. Require explicit settings and a verified root. Retain pause even when the original entry is unavailable.

Use the C.1 limits for direct user uploads. A browser session may end before the job. Persist the scoped file choices and validation data locally without message content. Stop on changed choices rather than selecting additional files. Keep the original checkpoint with the capture until acknowledgement. Keep partial counts visible. Library monitoring remains separately bound. Project Sources monitoring is unavailable in L-88. Confirm support before re-enabling it with the C.3 storage work. Old code is retained for regression and recovery review.

## D11 · M-88 · 28 December 2026 · #47 #53 #54 #78 #81

Proceed with C.3 while keeping C.1 restart and C.2 file acceptance open. Under the physical root lock, persist a local intent before creating a v3 maintenance file. Require matching physical and logical root, provider, workspace, installation, operation and unchanged empty or exact published bytes. Do not infer abandonment by age. A missing proof blocks automatic deletion. Manual removal requires a single reviewed empty claim from this installation, a fresh binding, explicit confirmation, drained writers and unchanged disk evidence. Older W10L stays preserved. A shared directory cannot exclude other machines by Web Locks alone.

After three busy admissions or an unresolved claim, retain the typed checkpoint and expose Retry. Carry uploads only on a verified path extension from the monitor stage’s immediate predecessor. Match a unique selected occurrence and verify original ownership, size, MIME and SHA-256. Publish a direct placement for the new revision. A changed leaf alone cannot authorize fetching new files under an old selection. Keep partial counts when evidence is missing.

Tools review and the explicit plain-text download of verified partial Configuration sections use the existing v3 binding. Never add Memory or raw provider payloads. No v2 retirement or Store release is authorized by this milestone.

## D12 · N-88 · 28 December 2026 · #53 #54 #78 #81

Proceed with metadata inventory in parallel with QA-0064 on M-88. Do not infer original availability from a listing, a name, an extracted text representation or an existing blob. Store the workspace-scoped Library and Project Sources observation in one versioned cae.inventory.resources artifact. Preserve provider identifiers, source-only records, folders and observed memberships. Suppress chat content, Memory, provider envelopes, raw diagnostics, URL fields and retrieval tickets. Treat incomplete listings as partial. Never infer deletion from absence. A partial empty result leaves the previous generation intact.

Start scans only on confirmation. Verify the saved directory before reading and again during publication. Return only aggregate counts to the panel. Existing v2 Library commands and alarms remain separate. Before retiring R06 qualify byte retrieval, exclusions, interrupted delivery, cache freshness and unchanged scans with native profiles. Keep M05 and M09 as separate acceptance gates.

For QA-0064 prioritize M05 on Claude and a parallel M09 with a fresh F. Use a dedicated profile and empty local folder for M09 when possible, so existing B in T cannot satisfy F. Keep provider quota failures BLOCKED. M11 remains Configuration. Widget upgrade evidence belongs to a separate old-profile run.

## D13 · O-88 · 28 December 2026 · #53 #54 #71 #78 #81

Allow explicit acquisition from a bound, verified cae.inventory.resources revision. Select up to 10 file identities and 64 MiB per batch, charging the route cap for unknown sizes. ChatGPT uses the existing Library and project file streams up to 16 MiB each. An eligible project alias may supply the same file after a failed Library lookup. Claude accepts revalidated original project files up to 8 MiB. Keep derived text, native documents, ambiguous references and unsupported representations out of original receipts. A listing cannot prove availability.

Persist catalog exclusions as local identity digests per provider and workspace. Scope them across catalog aliases and folder switches in this profile. Preserve already archived data. Chat upload policy, legacy jobs and remote content remain independent. Capture the root, inventory revision and policy at review. Recheck selected metadata before the first new transfer. Reject changed bindings or policies. Recheck each published receipt and both pinned targets before counting success.

A cae.inventory.original links its exact revision and member signature through cae.inventory.member and the common workspace blob through cae.attachment.blob. Distinct equal-byte records have separate links. Identical names carry no equivalence. Repeating a verified direct link skips network bytes. A new inventory revision requires new evidence and may reuse the stored binary after byte comparison. A silent remote change with unchanged inventory cannot be detected by replay. A failed batch stops at the first unresolved file. Review and reselect after interruption. Do not retire v2, activate catalog scheduling or claim durable catalog restart from this test.

Treat non-granted worker state as a read-only holder probe. Keep authorization in the writer. Preserve explicit release on pause. Leave R04–R08 open until native evidence and remaining callers are reviewed.

<a id="d14"></a>

## D14 · P-88 · 28 December 2026 · #53 #54 #71 #78 #81

Enroll Library and Project Sources together through Settings → Background archiving. Both are returned by the same provider inventory. The subscription is independent of chat scope, enrollment, upload selections and chat pause. Apply is required. Default to metadata only. Include all eligible existing and future originals only after the separate checkbox is applied. Use the catalog exclusions before enrollment. Manual catalog selection alone grants no background permission. Old v2 monitoring and after-inventory preferences do not enroll. Keep accepted manual operations and their destinations separate.

Pin provider, workspace, root marker and the physical directory. Use the common v3 writer and revalidate the registration, epoch and permission around publication. A missing tab, changed root, permission loss or provider cooldown leaves pending work. Never request permission, initialize, redirect or write to v2 in the background. Pause the old subscription before changing roots. The catalog and chat offscreen holders are independent. A retained handle cannot override writer permission.

A single recovery alarm selects the earliest eligible workspace per minute. Complete passes use the 5, 15, 30 or 60 minute interval. With originals enabled a slice handles at most three eligible records, up to 16 MiB each on ChatGPT or 8 MiB each on Claude. Each slice re-observes the inventory. The cursor is bound to its revision and exclusion set. A new token starts a new pass. Completed unchanged tokens avoid repeat transfers. This is change discovery, not a disk integrity audit. A changed snapshot can reuse a preceding verified link only for the same explicitly versioned member with matching signature. Other members require fresh evidence. A failed individual item leaves a partial result for a later pass. Permission loss, contention and provider backoff defer the scan. No absence implies deletion.

For native qualification use independent P-88 profiles and test-only catalogs. Check a metadata-only baseline with chat off, then enable eligible originals after excluding one file. Inspect a disk copy before reopening CAE. Verify a new project file, a second revision, a quiet interval, a restarted worker, a paused workspace, a refused root change and continuation with chat monitoring enabled. Do not upgrade the O-88 QA-0065 profiles. The current implementation still needs field evidence on retries, large catalogs, provider activity and partial listings.


<a id="d15"></a>

## D15 · Q-88 · 28 December 2026 · #53 #54 #71 #78

Keep manual Fetch at 1–10 files and 64 MiB. Apply Exclude and Allow in a single verified policy write for up to 10,000 checked rows. Preserve the workspace exclusion key and alias semantics. Separate background scope from manual selection. A saved list of hashed record/file identities limits future downloads even after Allow, revision changes or worker restarts. New identities stay metadata-only. Same-identity replacements follow the selected record. Exclusions always win. Reset restores the all-eligible policy only with scheduled originals off. Metadata inventory still covers the entire accessible workspace.

Preview the verified saved inventory and count using a temporary handle. Confirm on enrollment. Check the token again against the root, identity, revision, exclusions and scope before committing a subscription. Guard each scheduled pass against a changed or missing scope hash. Existing subscriptions with no approval hash require re-enrollment for bytes. Global mode permits new eligible files by design. A count describes the saved inventory at review time. No retroactive cleanup. Partial failure diagnostics retain only a bounded category.

<a id="d16"></a>

## D16 · R-88 · 28 December 2026 · #53 #71 #78

The shared monitoring form handles the transition to scheduled originals. It requests a preview against the current workspace, source tab and bound root, validates counts, and asks for confirmation before sending Apply. Cancellation sends no monitoring command. Each retry requests a fresh preview. A stale workspace, changed folder, invalid preview or changed draft interrupts the action. A caller-supplied approval is never reused. The worker still validates the inventory token. Metadata-only operation and pausing require no additional approval. There is no change to provider permissions or the disk format.

<a id="d17"></a>
## D17 · S-88 · 28 December 2026 · #53 #71 #79 #81

The Q01 defect was a second UI implementation of subscription changes. R-88 centralized preview and submission. S-88 gives both shells one mount in ui/polling-monitor.js. It composes ui/catalog-monitor.js and the existing form in ui/state.js. The shared controls own draft, discard, Apply, pause, resume, check, diagnostics and subscription listeners. The worker retains scope validation and partial lane acknowledgements. A changed root invalidates an outstanding approval. No changes to adapters, browser permissions, scheduler or writer.

The host supplies verified context, enrollment defaults, job presentation and portable export persistence. Restored choices enter the shared draft. The legacy inventory restore uses enabled=false after acknowledgment. Neither a v2 subscription nor a saved list grants new original access. Preserve separate tests for activation and file-system permission.

### Remaining boundaries

- Library still has manual inventory, selection, hydration and historical job views in panel.js. The shared controller owns the subscription. Retire the manual paths only after readback and restart parity.
- Configuration still has host-specific preview and export, with shared document formatting. Tools and Trash share services but retain legacy inspection, maintenance wake-up and commit observers. The three legacy resume calls after maintenance invoke scheduler startup, distinct from unpause.
- No C.3 exit based on R01 alone. Check both hosts, scoped and quiet passes, interrupted work and concurrent scheduling. Track Edge session loss separately.

<a id="d18"></a>
## D18 · T-88 · 29 December 2026 · #47 #54 #71 #78 #79

A verified workspace without a legacy destination uses the common service views. The shared catalog controller asks for the v3 subscription directly. A v3-only stop is scoped to that subscription. Manual catalog review reads the pinned inventory. Configuration opens verified sections on demand, renders text and offers an indented Markdown download. The Tools summary and Trash review read saved heads without a provider inventory call. Provider capture still requires live verification.

Local visibility lives in one CSD artifact per physical root and workspace, kind `cae.local.trash`, id `workspace-trash`. Only conversation heads and current direct catalog placements enter the move list. The row retains the logical identity, original revision and label. Review tokens cover root, scope, ledger head, catalog revision and visible selection. Each mutation requires explicit confirmation, one direction, at most 20 distinct reviewed keys, a verified source and a fresh list. Publish with an expected revision and verify the new head. A stale view must be reopened. Unverified evidence halts the operation.

Logical visibility follows the chat or catalog key across revisions. New collection indexes omit moved conversations. Catalog review flags moved files and both manual and scheduled catalog transfers filter them. Restore changes visibility without inventing a new placement. A missing source in a later provider inventory is not reconstructed. The operation neither changes remote data nor deletes working files or earlier exports. Shared bytes, history, chat uploads, chat monitoring and prior recovery evidence remain intact. This is not erasure or synchronization of provider deletions.

R06–R10 remain open. Keep independently bound v2 services, historical job recovery, startup probes and migration tools isolated pending parity. Inspect hot and cold reads, partial catalog coverage, conflict and crash behavior, larger inventories and previously used profiles. Do not redirect old work or remove files. No v3 purge is introduced.

**Interrupted publication.** Local review reads the ledger independently. If absent, a receipt scan for a different kind can account for that exact scoped identity separately, after rechecking absence. The default scan remains strict. Retrying the same confirmed change deterministically reconstructs the staged payload. The writer still enforces generation, checksum and conflicting stage checks. A committed receipt makes an old review token stale. No automatic deletion of staging evidence. On v2 detach, the shared Trash renderer clears cached legacy rows even where that view is hidden.

<a id="d19"></a>
## D19 · U-88 · 29 December 2026 · #47 #71 #72 #79

The worker chooses the working profile before registering listeners. Installation, worker load and browser startup share an in-flight pass. The only automatic owners are the v3 chat host, v3 resource catalog and shared manual queue. Older Library, snapshot, catalog, journal, Trash and migration controllers have no startup or alarm ownership. Clearing stale alarms is independent of dispatch. A late alarm cannot reopen its earlier job. Old subscription records can still contain enabled flags. Earlier builds can read those flags, so keep the old profile separate.

| Record | Recovery in U-88 |
|---|---|
| Typed chat path or batch | Require the typed contract and original scope. Keep the accepted operation and existing checks for pin, staged bytes and receipt. Respect intentional pauses. |
| Current provider-only download or batch | Preserve browser delivery reconciliation. Keep the existing manual database and alarm identifiers. |
| Earlier Vault job, migration or local component of mixed ZIP | Leave the whole job and original payload in place. No rebinding, continuation, cleanup or partial delivery. |
| Unrecognized manual contract | Retain outside admission and pruning. Report only a scoped count on explicit inspection. |
| Prior monitor, Library, snapshot, Trash or journal job | Ignore stale worker events. No import or transfer to the current scheduler. |

The source and Store layouts use the same generation selection. The toolbar reads current job and subscription state. Earlier bindings cannot automatically supply a folder on panel open, focus or storage readback. The job count is limited to pending manual records. It grants no resume authority. Current v3 records still require valid browser access and may wait for confirmation. Reconnection does not opt older jobs in.

Compatibility implementations, shared IDB names, historical diagnostics and old layout fixtures remain for regression and review. Qualification on previously used profiles, explicit disposition of mixed archives and static removal of dormant code from distribution are open. No purge or background conversion is authorized.

<a id="d20"></a>

## D20 · 29 December 2026 · V-88 · Distribution boundary and qualification

D04 combines retirement with the transition. The original six tasks for Standalone now have these checks inside C.3.

1. Only the working host admits saves. No installed v2 registration, writer or automatic recovery of legacy jobs.
2. Working access checks directory identity without the old index. Chat and catalog schedules use the shared v3 writer. Older mixed jobs stay inactive.
3. No installed migration, automatic conversion, cleanup of old roots or fallback to their handles. Keep persistent database and alarm identifiers for continuity.
4. Keep the common v3 service UI and job controls. Earlier migration controls and duplicate controllers leave the installed path. Historical tests and dormant compatibility markup still exist. Full UI cleanup remains separate.
5. Test and Store packaging omit the former modules. Three shared scripts lose their marked historical sections at packaging time. Verify exact installed bytes, script graph and runtime admission. Never load the development source tree as V-88.
6. Require [QA-0069](QA-0069.md) on clean and copied profiles. Missing historical jobs cannot count as an upgrade pass. Check stale Trash, restart and concurrent subscriptions. Preserve R09 and separate unattended access evidence.

V-88 remains an internal .88 build. Readable Vault, recovery of older mixed exports and separate Rebuild Assistant work are deferred. No release or profile conversion is implied.

<a id="d21"></a>

## D21 · 29 December 2026 · W-88 · Standalone interface

The original D is the technical exit of C under D04. Its goal is independent operation without an indexed v2 folder. The product path uses provider adapters, common commands, working access, typed publication and separate services. CSD represents dialogue content. Catalog observations, original blobs, configuration, jobs and Trash retain their own contracts. Direct download does not require an archive. Source still contains historical tests and inactive compatibility sections. Internal database names and shared manual status keys retained for continuity are not a v2 writer.

W-88 omits old connection, inventory, configuration, snapshot, claims, journal, reconciliation, integrity and Trash controls from popup, panel and settings. Only the shared service mounts actions there. The existing isolated Chromium test now loads the shipped projections. Keep compatibility fixtures out of installed paths. The widget reads current manual, catalog and chat state. Bind the ChatGPT tab via the storage profile validator without loading LibraryStore. Remove old chat-index and shared-receipt IPC from the working worker UI.

For a joint enable, revalidate the reviewed catalog before the immediate chat capture can acquire its writer. Keep disables first, real contention visible, independent outcomes and root checks. This is ordered execution, not an atomic multi-service commit. No silent retry of an old approval. Recheck E03 in the field.

R09 still needs paired evidence with a stable baseline. R11 still needs field verification of widget state and account switches. The install audit does not qualify all R01–R12 operations. Compare the working list with the independent saved inventory, verify interrupted operations, permissions, exclusions and replica protection. Keep the unavailable legacy workflows out of normal use. Readable Vault, the optional Rebuild Assistant and broad UX changes remain subsequent work.

<a id="d22"></a>

## D22 · 29 December 2026 · Manual queue and Vault-first planning

The [incident and reproduction](EVIDENCE.md#manual88) establish a shared admission problem. They leave the reason for individual failures open. Preserve QA-0070 and its original evidence requirements. Prioritize #82 within C.3. Keep the retirement criteria of D04 and D21. The four increments of the [manual export contract](../../specifications/manual-export.md) are independent of decision numbers and release labels.

Use working-host and both installed shells. Preserve durable boundaries, the legacy filter, provider cooldown and writer isolation. Adopt #83 with explicit offline selection, a reviewed network budget and evidence per occurrence. A granted folder alone cannot authorize #84. The existing chat scheduler already interleaves recent and older candidates. Extend it only where scale or recovery tests expose a gap. Add bounded catalog fairness under #53 and #78. Reject a heartbeat dependency, blanket tab-policy changes and broadcast signed locators. Keep #69 research conditional, with no changes to provider permissions, privacy behavior or distribution in this revision.

<a id="d23"></a>

## D23 · 29 December 2026 · X-88 · C.3 correction and exit audit

Accept the required W-88 field cases. Transfer W04 to conditional X07 under #81. Keep D22 queue policy in the shared manual controller and its pure scheduler. Adapters supply content. Installed shells select an operation by ID. No provider-specific admission or alternate writer. A disjoint download can progress while a failed job retains its selection. Keep the first three manual follow-ups (#83, #84 and conditional research) outside X-88.

Start the technical D checks as the [exit review](c-exit.md) under D04. Require [QA-0071](QA-0071.md) for X-88. Report the results of the installed package audit and outstanding operation evidence separately. No change to the frozen baseline, Store manifest, recovery scope or Readable Vault.

<a id="d24"></a>

## D24 · 30 December 2026 · C.4 · Y-88 · page contracts before E

Accept D22 within the measured X-88 scope (#82). Before visual work use the existing Current, Chats, Library, Configuration and Trash pages through a shared command contract (#79). Page views receive actions and view data. The controller owns browser ports, operation routing and scope checks. Workspace control owns v3 gestures. Keep browser activation on the initiating page. Widget actions use a local port. Validate the same boundary in both installable packages. Do not introduce another provider implementation or change writer semantics.

Shell composition, provider capabilities, navigation and preferences stay explicit at the edges. Settings and Tools retain their current composition. Diagnostics and Monitor may show operational detail. This exception does not authorize direct publication, adapter access from the views or a parallel monitoring policy. Gemini and Grok remain separate trials. Gate E on review of QA-0072 and remaining C/D risks. Readable is deferred.

<a id="d25"></a>

## D25 · 30 December 2026 · C4-Z88 · scope of the last C/D correction

Accept the measured P0 results on Y, preserve the three observations as separate regressions and require an explicit cold-start control. Defer E and Readable. Keep the existing pages, selection semantics, explicit provider refresh and v3 destinations. Restore list, filter and section workflows on Files and Configuration within the supported CSD data. Never manufacture provider originals, schedules, Memory, readiness or an offline chat from incomplete records (#54 #78 #83).

R01/R02/R11 · Let a shell own a workspace session independently of diagnostic registration. Both shells consume the same chat projection. Read exact live IDs in bounded windows through the existing storage port, scoped to the current workspace and physical folder. Keep visibility, local integrity, capture contract and provider currency separate. Absence requires a successful lookup. A partial response never authorizes a write. Page changes may read saved metadata. Provider reads, download and policy changes remain explicit. No new persistent index. Preserve native permission gestures and job IDs (#47 #79 #81).

R04/R05/R12 · Retire the old parallel control messages. Keep provider activity signals, diagnostics and the scoped job bridge. Use typed progress in the widget. Read back Resume during a slow transition. Reattach detached widget hosts only when shown. Preserve opt-in and per-tab dismissal (#38 #52 #53). R01 packaging removes four unused modules. popup.js and lib/api.js retain comment-only entries for the existing release validator (#48). Changing release automation is out of scope.

<a id="d26"></a>

## D26 · 30 December 2026 · C4-AA88 · final C/D correction and separate release review

Preserve Z at 0180f34. Keep [G-E01](EVIDENCE.md#qa0072e) failed in its original matrix. Normalize provider times, separate global inventory from per-row evidence, require visible file choices and block hidden consent, use bounded readback on Pause and Resume. No change to archive formats, provider fetch, activation policy, writer, grants or manifest version. Review [QA-0073](QA-0073.md) before technical acceptance and [Beta v3](beta-v3-review.md) separately before publication. This revises the post-C order in D06 for planning only. Migration first, Readable next and full UI work last, subject to that review. #43 #47 #52 #53 #54 #71 #72 #77 #78 #79 #81.

## D27 · 31 December 2026 · C4-AB88 · verified revision and standalone Beta v3

#9 #43 #71 #79 #81. Preserve AA G-01 FAIL. D distribution checks accepted within scope. C.4 awaits QA-0074. For a time-only mismatch allow one explicit scoped provider observation of the active path. Require validated identity, matching contract, unchanged verified Vault head, exact detail timestamp and semantic digest. An older detail cannot confirm a newer list. No tolerance window, background fetch, writer, new grant or persisted proof. Clear on session or evidence reset. Keep time=0 observable separately from detail confirmation.

Supersede the Store replacement test in D26. Assess fresh-install manual and unattended operation, majority file and settings coverage, fidelity, isolation, reliability and comparison with applicable reference tools per provider. No Store submission, upgrade, mandatory legacy command set or compatibility work in that assessment. Then consider migration, Readable and redesign.

## D28 · 31 December 2026 · C4-AC88 · ChatGPT verification and standalone qualification

#9 #43 #71 #79 #81. Preserve [AB results](EVIDENCE.md#qa0074). Wire the explicit D27 check through the ChatGPT list renderer. The clicked live row identifies the dialogue even when the current tab shows another chat. Require the same inventory, connection, verified workspace and tab around the detail read. Continue checking the local head and content. No clock tolerance, automatic reads, writes, manifest or access changes. Claude uses its existing route.

Start independent Beta assessment now. Keep C.4 open for a witnessed G-01 mismatch and both outcomes. D retirement remains accepted only within package scope. Require separate evidence for unattended wake and broad product coverage. Fix and retest material gaps before starting migration #72, followed by Readable #77 and full UI redesign. No publication decision.

## D29 · 31 December 2026 · AD88-PREP · AC acceptance and distribution cleanup

#9 #43 #47 #71 #72 #79 #81. Accept C/D within [audited scope](audit-ac88.md). Keep G/C-05 BLOCKED for trigger attribution only. [QA-0076](QA-0076.md) qualifies independent Beta readiness on unmodified AC-88. AD preparation runs in parallel. Remove legacy migration admission, planning and navigation from distribution. Preserve inactive records and working queue guards. Historical source fixtures remain isolated under D19–21. No new migration reader, installation change or writer. M1 follows review of coverage and required fixes. Readable and full UI follow migration.

## D30 · AD88-M1 · 31 December 2026

#71 #72 #56 #57 #79. Owner deferred QA-0076 for budget. Keep AC and its protocol available, no Beta verdict. Supersede the D29 sequencing prerequisite. Proceed with isolated local v2 inventory and prepare migration ahead of Readable Vault. Batch changes until a real environment is needed for a decision.

Move the former import controller and wizard to tests/history. Use the already distributed AD working queue as source. Do not delete retained records or resume old tasks. The existing retirement exclusion for the former UI path remains. Settings opens a separate local page. Explicit read selection of a v2 root permits scanning registered ChatGPT and Claude workspaces in it. No service registration, provider session, target, persistent state, write or reusable authorization in M1. See [M1](ad88-m1.md).

## D31 · AD88-M3 · 31 December 2026

#71 #72 #56 #57 #79. Owner grouped M1–M3. Use a separate foreground page, one verified workspace, explicit metadata scopes, immutable selection and a fresh physical v3 root. Keep the D30 offline page. The host reads through existing profiles and uses the common typed writer, provider graph capture and original links. One checkpoint owner per destination, CAS, separate staged payload and proof transactions, explicit restart only. Preserve v2, local effects and unresolved outcomes. No subscription import, automatic activation or trusted binary reuse from v2. Require M4 field evidence before release conclusions. See [scope](ad88-m3.md).

## D32 · AD88-M3R · 31 December 2026

#72 #56 #71. Keep D31 plan identity, evidence rules and original checkpoint schema. Only a validated graph for the intended identity with provider-active evidence and unconfirmed dialogue coverage may be deferred. No placeholder, verified claim or automatic fallback. Preserve pending work ahead of retries. Repeat explicit consent and recheck all receipts. Scope, format, access, integrity and ownership errors still stop the run. Allow explicit bulk selection of eligible originals after catalog selection only. Never expand a saved plan. Distinguish remembered roots from the source/destination pair. Preserve separation in both directions.

## D33 · AD88-M3S · 31 December 2026

#72 #56 #71. D32 still applies. Preserve voice transcripts as utterances and audio references independently of binary availability. Reject incomplete pagination as graph proof. An explicit export of available active text from a validated deferred observation stays outside the writer, checkpoint and reconciliation counts. Separate dialogue evidence from currency and selected-path contract. Count inventory placements by row. Never infer original integrity from a label.

## D34 · AD88-close / AE88-R1–R5 · 31 December 2026

#71 #72 #77. Accept M1–M3 development under QA-0077. Preserve D32 and D33. Keep M4 open. Use B1 C6 and D06 for offline read-only projection. Preserve collection mode. Opt in to configuration and originals. Verify current members, respect Trash, publish index last and retain prior files.

## D35 · AF88-R1 · 31 December 2026

#43 #77 #72. Keep Snapshot independent of open tabs. Enable persistent projection only for a verified active provider workspace, pinned Working root and dedicated separate output. Subsequent reads are local. Separate projection categories from capture rules. Individual exceptions deferred to UX. One-way projection only. Preserve D34. For immutable first-generation graphs, allow a strictly newer, complete, provider-confirmed archive path with verified archive and project metadata. Require initial publication proof. Keep prior graph in its original generation, never claim a refreshed graph. Reject equal-time replacement, loss of mandatory coverage and local revision conflicts. No retention or deletion authority over Working records.

## D36 · AG88 · 2027-01-01

#77 #43 #47 #79. Keep local snapshot and management available without a provider. Limit offline controls to existing target status, permission recovery, refresh and disable. Enrollment still verifies active workspace. No automatic permission prompts. Separate retired bytes from freshness. Restore scoped local Trash notification. Remote observation needs separate evidence. See audit-af88.md.

## D37 · AH88 · 1 January 2027

#77 #43 #47 #79. One-time setup within the same browser profile and extension identity. Restore bindings automatically on worker/browser startup and extension update. Never enroll a new destination implicitly. No separate recurring access checks for the user. Request permission only on explicit action after grant loss. Keep automatic recovery local. See audit-ag88.md and QA-0081.md.

## D38 · AH88-close / UX-0 · 1 January 2027

Maintainer closes step 4 as a functional prototype. No upgrade of blocked cases to PASS. #77 #81 #85 remain RC work. Start step 5 with UX audit #41 #45 #46 #47 #50 #52. Retain Popup, operational Side Panel and optional shared Settings tab. Give Vault a separate entry. Distinguish W write authorization from mirror read access. Preserve offline Snapshot and independent projection. Detailed arrangements and sequence in [UX-0](ux-audit-ah88.md) are proposals.

## D39 UI

2027-01-01 · Step 5 · #41 #50 #52 #77 #85. Side Panel owns the action model. Derive Popup shortcuts and widget observation per action. Only the relevant panel section initiates user workflows in dedicated tabs, with prerequisite guidance. This entry rule excludes Developer mode, which remains opt-in. Layout open. Preserve local operation without a provider where supported. Capture and projection have four combinations. Working and Mirror evidence are separate from policy and from each other. See [discussion and open questions](../../ui-ux/discussions.md). No runtime change.

## D40 UI-0 · 2 January 2027

#71 #41 #50 #52 #77 #85. Maintain D39. Freeze UX-1.3c for contract design. Views own DOM, scoped ports carry data, commands and events. Browser gestures stay local. UI-0 v1 is a proposed contract, no runtime approval or field qualification. Audit AH separately from excluded source history. [Plan](../../ui-ux/ui-0/README.md).

## D41 · UI1-RCA-01 · 2 January 2027

D41 #71 #46. Only jobs.batchStatus connects the new panel component to Working Vault. Guard both sides of the read by scope and reject ambiguous history. Keep all other new actions on a separate test adapter. Retain existing AH routes through acceptance. [Boundaries and checks](../../ui-ux/ui-1.md).
