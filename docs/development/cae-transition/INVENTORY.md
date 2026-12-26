# Stage A · Functional inventory of 0.2.2.88

## A.4 · Reviewed dispositions

Use [dispositions.csv](dispositions.csv) for the 37 decisions and [retirement.csv](retirement.csv) for the 12 conditional removals R01–R12 and four shared dependencies G01–G04. Join by operation ID to [A.2 paths](a2/operation-paths.csv) and by case ID to [A.3 evidence](a3/evidence.csv). The first-pass suggestions below are historical where they differ.

- KEEP covers 32 groups. Preserve the user outcome or safety property. Individual v2 dependencies and duplicate entrances may still be retired.
- TEMP covers MON-04 and V3-01. Replace the second subscriber and duplicate UI. Retain revision checks, grants, verified receipts and service implementations needed by ordinary commands.
- DIAG covers DG-01. Isolate privileged trace collection while retaining ordinary status and safe error recovery.
- LEGACY covers LEG-01. Retire inline migration and rebuild in C. Leave existing archives untouched.
- TRIAL covers EXT-01. Keep Gemini and Grok isolated and outside the ChatGPT/Claude acceptance scope.

B1 has 11 groups, B2 eight, B3 nine and B4 six. HOLD identifies three groups with no new B implementation, RD-01, LEG-01 and EXT-01. A HOLD still requires preservation or explicit retirement checks. There is no authorization to delete an implementation solely because its reference test passes.

Each R row gives a caller, affected behavior, intended replacement, earliest review and test. A review date is not permission to remove. In B record why extraction is impractical where v2 layout, queued state or coupled user gestures prevent independent replacement. Add a source marker only at the actual call when touched. Reconfirm affected callers, package, tests and independent side effects on the replacement revision. Shared guards survive unrelated deletion.

## Earlier passes

[A.3 provider comparison](a3/README.md) · [A.4 review rule](a3/review.md) · [A.2 route mapping](a2/README.md) · [Probes](a2/PROBES.md) · A.1 record below

First pass · 26 December 2026 · #80 · [Status](STATUS.md) · [Evidence](EVIDENCE.md)

The reference is commit 79b98a6. The target providers are ChatGPT and Claude. The table records implementation and proposed disposition. A named test protects a relevant invariant, not every UI path in that row. Evidence marked QA refers to the specific build and environment in the [evidence register](EVIDENCE.md). Never promote an older result to acceptance of the transition.

[Entry points](entry-points.csv) lists static HTML controls by surface and literal Working Vault control registrations. Multiple records can serve one operation. Hidden or disabled markup still appears. Runtime-generated actions, context, handler reachability and actual enabled state need a separate review. [Capability declarations](provider-capabilities.csv) preserves provider differences, evidence IDs and code paths. [Native test results](native-results.csv) lists actual suite outcomes. Test names below omit tests/ and .test.js.

## User operations and implementation anchors

The family column connects to the entry-point list. B denotes extraction without feature change. C denotes a required switch or replacement. A retirement applies to the named dependency or duplicate control, preserving the user outcome unless it is explicitly obsolete.

| ID | Behavior and scope | .88 implementation anchors | Regression anchor | Decision or outstanding question |
|---|---|---|---|---|
| UI-01 | Popup, panel, settings tab, service navigation, theme, return and focus | panel.js, popup.js, ui/navigation.js, ui/provider-shell.js | rev121322-common-ui | B isolate presentation state. Verify Back, selected provider and repeated open |
| UI-02 | Provider widget and activity commands | ui/widget.js, ui/worker-ui.js | activity-hub | B preserve existing actions. Check tab-local dismissal and provider parity #52 |
| UI-03 | Session, account, workspace, provider change, tab recovery | lib/tab-bootstrap.js, lib/provider-read-bridge.js, content.js | worker-tab-recovery | B verified context invalidates stale actions. No cross-account state reuse #65 |
| CUR-01 | Current active path, branch changes, streaming and refresh | lib/current-conversation.js, lib/tab-activity.js | current-conversation | B independent of monitoring. A partial observation cannot replace a complete record |
| CUR-02 | Message selection, categories, preview, count and stale selection | ui/message-list.js, lib/export-selection.js | manual-selection-jobs | B preserve selection across refresh only with matching identities. Recheck Claude |
| CUR-03 | Download Markdown, HTML, JSON CSD and available attachments | lib/manual-output.js, lib/conversation-package.js, lib/zip.js | manual-download | B no folder required. Distinguish handoff, cancellation and missing originals |
| CUR-04 | Save complete path independently of download filters | panel.js, lib/manual-jobs.js, lib/archive-storage-port.js | current-vault-guard | C one verified receipt for the full selection. Manual save must not widen monitoring |
| CUR-05 | Image-only replies, visible blocks, unknown content and native documents | lib/csd-core.js, lib/structured-document.js, providers/chatgpt/normalize.js, providers/claude/normalize.js | rev12112-capture-fidelity | B preserve evidence and explicit limitations. Check #49 #64 and RES-0022/23 |
| BAT-01 | Inventory, archived state, projects, search, grouping, filters, Select visible | ui/tree.js, ui/chat-list-cache.js, panel.js | selected-projects | B decouple listing from folder permission. Unknown local status stays unknown |
| BAT-02 | Download selected chats as ZIP with optional resources | panel.html, lib/manual-jobs.js, lib/manual-output.js | manual-selection-output | B preserve offline-from-Vault download. Compare rev.2 Chats regression in evidence |
| BAT-03 | Save selection to archive, repeat, individual failures, prior complete revision | lib/archive-jobs.js, lib/archive-storage-port.js, lib/manual-jobs.js | rev12124-writer-admission | C replace v2 output under the existing action. Check per-item results and conflicts |
| JOB-01 | Progress, Stop, retry, recovery, unfinished manual work | lib/manual-store.js, lib/manual-jobs.js, lib/archive-job-runtime.js | manual-recovery | B keep job ownership outside view. C preserve pin and cancellation. QA-0044 S12 live retry open |
| ACC-01 | Pick, reconnect, verify, change and disconnect by workspace | lib/vault-access.js, lib/vault-onboarding.js, ui/vault-dialog.js | common-vault-access | B separate user gesture from binding decisions. C one connection per active scope |
| ACC-02 | Holder, permission, worker wake, loss of grant and idle recovery | lib/vault-context.js, offscreen.js, lib/background-services.js | offscreen-context | #81 independent native disk proof needed. Paused and permission are independent |
| ACC-03 | Ownership, lock, writer claim, transaction and recovery | lib/vault.js, lib/writer-coordinator.js, lib/vault-v3-runtime.js | writer-claim-recovery | C keep physical identity and guarded commit. Exercise stale claim and competing writer |
| MON-01 | Enable, discard, edit, pause, resume, scope and intervals | panel.js, ui/provider-shell.js, lib/sync-policy.js | sync-access-lifecycle | QA-0044 S01–S07. B preserve opt-in and cutoff. C no policy broadening #53 |
| MON-02 | ChatGPT change hints, quiet period, inventory, retries | lib/sync.js, lib/tab-activity.js, lib/background-activity.js | sync-activity-signal | C preserve event-driven checks and scheduled work. Do not reduce to periodic polling |
| MON-03 | Claude polling, durable queue, change detection, rate limits | lib/background-monitor.js, lib/background-services.js, providers/claude/background-profile.js | background-monitor | B generalize control only. C preserve cooldown, restart and per-item failure isolation |
| MON-04 | v3 update of already tracked chats and revision confirmation | lib/background-monitor.js, lib/working-vault.js, lib/vault-v3-runtime.js | monitor-revision88 | QA-0055 R1–R5. C prove new eligible discovery separately. Retire Start v3 updates |
| MON-05 | Project sources and resource metadata monitoring | lib/legacy-library-scan.js, lib/sources.js, lib/library-jobs.js | library-inventory | ChatGPT project monitoring declared. Claude declares it absent. Record new coverage separately |
| MON-06 | Monitor state, check now, alerts, deferred work, cooldown | ui/polling-monitor.js, ui/catalog-monitor.js, lib/background-host.js | durable-api-cooldown | B supply structured outcomes. No interpretation of translated UI strings |
| LIB-01 | Inventory, categories, search, origins and links to chats/projects | lib/library-inventory.js, lib/resource-catalog.js, lib/library-store.js | library-links-provenance | B distinguish catalog from original. C preserve chat-only objects #62 #78 |
| LIB-02 | Original transfer, partial coverage, Stop and resume | lib/library-jobs.js, lib/source-transfer.js, lib/library-vault.js | library-job-recovery | C verify byte identity, incomplete streams and replay without duplicate transfer |
| LIB-03 | Generated outputs, mutable artifacts, historical versions | providers/claude/api.js, lib/working-vault.js, lib/csd-artifact.js | claude-working-vault | C preserve evidence across revisions. No automatic substitution of latest #66 #76 |
| CFG-01 | Account, workspace, personalization, instructions, schedules and skills | lib/config-inventory.js, providers/chatgpt/configuration-profile.js, providers/claude/configuration-profile.js | configuration-inventory | B provider-specific coverage. Exclude Memory and secrets. Claude schedule support unknown |
| CFG-02 | Snapshot, refresh, history, local readback and Markdown export | lib/configuration-reader.js, lib/configuration-writer.js, lib/configuration-document.js | configuration81 | C direct provider capture without indexed v2. Verify saved content after restart #54 |
| CFG-03 | Projects, source inventory, pasted content, eligible original files | lib/sources.js, lib/source-transfer.js, lib/workspace-snapshot.js | library-source-dedup-integrity | C retain provenance and reported partials. Audit Claude shared and archived projects #67 #68 |
| TR-01 | Deletion observation, local Trash view, queued restore and purge | lib/trash-index.js, lib/trash-jobs.js, ui/trash-controller.js | v029-trash-queue | C keep local actions distinct from provider events. Absence in list alone cannot authorize deletion |
| MT-01 | Reconciliation, integrity audit, maintenance and confirmations | lib/vault-integrity.js, lib/vault-maintenance.js, ui/tools-service.js | vault-maintenance-guard | B split commands and read models #47. C replace layout-dependent checks |
| MT-02 | Journal, claims, receipt reconciliation and recovery | lib/journal-maintenance.js, lib/service-journal.js, lib/writer-coordinator.js | rev128-service-journal | C reconcile approved operations in original scope. Keep intervention visible |
| MT-03 | Generations, exact restore, cold inventory and replica conflicts | lib/vault-v3-fsa.js, lib/working-vault.js | replica-directory | QA-0047/48. C check cold reconstruction, no silent winner on Drive conflicts |
| DG-01 | Support report, access, writer and provider diagnostics | lib/vault-diagnostics.js, lib/provider-diagnostics.js, lib/archive-job-diagnostics.js | provider-diagnostics | B maintain developer separation. Confirm safe exported fields and per-scope outcomes |
| V3-01 | Test-only save, inspect, selected batch and interruption | ui/tools-service.js, lib/working-vault.js | working-vault84 | C replace duplicated controls with ordinary save and verified status. Preserve data checks |
| V3-02 | Late originals, placements, batch recovery and continuity | lib/working-vault.js, lib/vault-v3-fsa.js | vault-batch85 | C original bytes must remain linked to correct versions. Exercise unchanged retry |
| RD-01 | Existing collection, Markdown and offline HTML | lib/readable-vault.js, lib/readable-vault-fsa.js | rev1215-readable-vault | Preserve tested work. Resume after C. Check edited destination and offline links #77 |
| LEG-01 | Former migration, v2-only review and rebuild preview controls | ui/migration-flow.js, lib/vault-import-v1.js, lib/legacy-retirement-review.js | vault-migration-v2 | RETIRE IN C. Fresh provider archive replaces migration for test transition. Optional exceptions #72 |
| EXT-01 | Separate Gemini/Grok visible-content experiments | providers/visible.js | adapter79 | Historical scope only. Do not infer supported release parity or widen permissions |

## Candidate retirement records for B review

| Caller and owner | Existing dependency | Replacement and deletion proof in C |
|---|---|---|
| panel.js and ui/provider-shell.js → access controller | Direct directory and writer calls intermixed with view state | Bridge retains the user gesture. Controller validates scope and root. No direct storage command in components. Rerun ACC-01/02 |
| Manual/archive jobs → storage owner | lib/vault-v2-dialogue.js and v2-specific writer/index behavior | Typed CSD/v3 commit and verified receipt. Keep BAT-02 independent, run BAT-03 and JOB-01 without v2 registration |
| Background services → scheduling owner | Compatibility inventory and library scans tied to v2 state | Replace persistence and indexing while retaining observation, cutoff and deadline semantics. Run MON-01–06 on a fresh v3 root |
| Tools → configuration owner | saveConfiguration from indexed_v2 | Direct scoped observation with saved revisions. Remove indexed prerequisite after CFG-02 readback |
| Tools → archive owner | Parallel controls in attachWorkingVault | Route ordinary commands to the same services. Remove duplicate entry points only after V3-01/02 and MON-04 exercise them |
| Migration UI → packaging owner | Old import and retirement helpers | Remove ordinary imports, jobs and controls. Inspect shipped ZIP, command registration, worker startup and alarms |

Only LEG-01 and the named obsolete dependencies are slated for removal. Candidate extraction deferrals require a concrete reason in B. A.2 supplies the static tracing. A.3 records provider differences, supporting cases and open evidence gaps. The A.4 register above gives the current dispositions and missing proofs.
