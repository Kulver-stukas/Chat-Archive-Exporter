# A.2 · Operation paths, dependencies and controlled experiments

26 December 2026 · .88 runtime 79b98a6 · #80 · [Status](../STATUS.md) · [A.1](../INVENTORY.md) · [Probes](PROBES.md)

**Stage A remains active.** This pass traces code and tests two dependency hypotheses. Behavioral qualification by provider belongs to A.3. No extension file, manifest, test baseline, release workflow or test profile was changed in the published branch.

## Reading the trace

1. [Operation paths](operation-paths.csv) joins all 37 A.1 IDs to the command, provider split, effect, next check and one relevant baseline test. This is the reviewed route table.
2. [Control routes](control-routes.csv) groups all 503 HTML occurrences into 179 selector/family pairs. Look up the matching registration by file, line and one-based column in [listeners](listeners.csv). Coordinates target 79b98a6. Format selectors share an aria-label. A.2 separates Current from the batch destination at line 48. Dialog values are consumed on close. Some controls are read as fields or used only for copy fallback.
3. [Working routes](working-routes.csv) traces 33 literal registrations. One readable registration loops over two formats. The groups in ui/tools-service.js:93–101 request 38 additional placements of 21 distinct actions across seven sections. Each placement reuses an existing handler. Availability depends on host section, scope, developer mode, selection and binding.
4. [Boundary call sites](boundary-calls.csv) flag 314 call expressions for review. The number includes browser adapters and legitimate read-only probes. It is **not** a count of architectural violations. See the ownership decisions below.

Static method: Node 24.24.0, Acorn 8.19.0. Parsed 150 JS files at repository root and in ui, lib, contracts, providers and the two provider folders. Collected 231 addEventListener calls, 68 addListener calls, 61 event property assignments (including storage callbacks) and 89 helper invocations. These 449 source sites include both registration helpers and their callers. Counts do not equal interactive actions. Literal loops, selectors and aliases were joined and indirect bindings reviewed. Callback text is a short lookup hint. The call-site scan targets named browser, writer and storage expressions in the root UI scripts, ui and providers. It misses computed calls and aliases and can include non-storage symbols. No static match proves runtime reachability, feature parity or safe removal.

## The routes that must stay distinct

| Trigger | Where the decision lives today | Effect and B/C implication |
|---|---|---|
| Popup, panel or options opened | Actual popup loads panel.js. Its last line delegates to ui/provider-shell.js:57–69, selecting ChatGPT legacy, Claude, neutral or trial | The standalone file popup.js is a different path. Packaging still requires it. Check #48 before deletion |
| Chat selection, collapse, local export | ui/tree.js:14–38 and ui/message-list.js:16–39 call callbacks from panel.js and the provider shell | Keep selection and redraw in presentation. Scope, archive eligibility and stale branch checks belong to the operation |
| Add/remove chat exclusion or change time interval | ui/archive-views.js:25–81 and 207–233 share a provider/account restriction key and Web Lock. Both read, compare and write storage | B extract one policy update service with stale-edit checks. Do not mistake the settings Apply command for the only writer. Verify that interval changes retain exclusions and cutoff |
| Download vs save | ui/state.js:213–217 → worker.js CAE_ARCHIVE_JOB → lib/archive-jobs.js:9–23,56–62 | Remote-only ZIP needs no writable Vault. Local archive inputs still require binding. ChatGPT manual and Claude export both reach manual jobs for download. Claude manual instead reaches workspace snapshot |
| Ordinary manual vs experimental v3 | lib/working-vault.js:689–707 executes selected paths sequentially with a local stage and receipt. Line 734 submits a single typed manual job | C must preserve resume behavior and show per-item outcomes. Do not infer durable batch continuation from a successful single save. Keep the selected path until its replacement passes an interruption test |
| Reconnect and visibility | ui/tools-service.js:157–165,254–255,374–377 uses query-only auto-restore. Explicit reconnect can request access, then sends open | Restoring a shortcut is distinct from changing a subscription. Forget clears shortcuts only. Pause releases the typed holder. Check temporary permission separately |
| Widget and toolbar | ui/widget.js:72,103–132,144–170 → ui/worker-ui.js:103–119,205–234 | Dismiss sets local flags. Status checks can call a provider writer for a directory and permission. Panel opening saves a window-scoped intent. Move status assembly out of UI, retain user gesture for opening |
| Developer and maintenance actions | ui/tools-service.js:30–53,398–437, ui/snapshot-vault.js:103–125 and panel.js:1708–2084 | Diagnostic commands, bound direct writer calls, confirmation dialogs and journal commands coexist. Preserve scope and freshness checks in the service contract #47 |

## Worker and event sources

| Source | Handler and dispatch | State / hidden dependency |
|---|---|---|
| Entry, startup, install or update | worker.js:184–199 starts onboarding, archiveJobs.startup and every working monitor. Install/update also recovers eligible tabs | Two startup lists. Changing the ordinary job registry alone leaves typed monitoring active |
| Alarm | worker.js:150–153 first matches workingMonitors and returns, otherwise archiveJobs.alarm → archive-job-runtime host | Manual, background, library, snapshot, catalog, trash and journal work share the ordinary host. Test old alarms after restart |
| Browser download change | worker.js:154 → archiveJobs.downloadChanged | Save intent, Blob lifetime and terminal result differ. lib/manual-jobs.js:746 needs the same offscreen document as the holder, through another target |
| Folder access | background-services.js:38–45,88–97 → vault-context.js:67 → offscreen.js:74–85 | Worker permission is independent from retained state. The offscreen listener retrieves the pinned directory through the manual store. A failed holder can coexist with an enabled monitor |
| Provider port | content.js CAE_API on ChatGPT, lib/provider-read-bridge.js:8–9 on Claude | Provider session and capability checks, read callbacks, source bytes and disconnect. Content signals do not authorize writes |
| Current activity and monitor hints | lib/tab-activity.js sends hello and hint. worker.js routes Current lease and hints via activity-hub and background-host. lib/network-activity.js:44–49 registers request start, completion and error | Current watch and background eligibility remain separate. Hints require authoritative verification. Deletion observation has its own provider capabilities |
| Tab activation, load, close or focus | worker.js:156–182 and ui/worker-ui.js:193–205 | Re-arm subscriptions, repair tab bridge, resume jobs, clear per-tab destination, refresh badge and access observations. Shared browser events have multiple subscribers |
| Panel connect and disconnect | worker.js:203–220 binds account and probes legacy access, including on disconnect | This channel observes lifecycle. It does not prove typed monitoring works after worker idle |
| UI or compatibility message | worker.js:34–149 validates sender and command. lib/archive-jobs.js:195–219 translates compatibility messages | Do not drop legacy wire names merely because a new caller uses a typed command. Verify remaining content, recovery and status callers |
| Storage change or provider switch | ui/provider-shell.js:57–89, ui/archive-views.js, ui/state.js and panel.js listeners | Scope changes can invalidate asynchronous responses. Do not retain the old provider's choices or binding |

## Proposed order for B review

1. Extract the destination and command preconditions first. Test remote-only ZIP, a local-only selection, vault save and cancellation on both providers. A single global writable flag would break browser download.
2. Extract the policy mutation and structured status paths, including the two direct restriction writers and widget status. Preserve the existing policy. Exercise concurrent edits and retry deadlines.
3. Separate provider identity/observations from writer construction. providers/chatgpt/job-profile.js:72 returns a legacy writer. providers/claude/storage-profile.js:12 creates a scoped instance and reads registration data. Keep identity and physical writer coordination intact.
4. Record any v2-bound replacement in C with a removal test. lib/vault-v3-runtime.js:5–9 also reads Readable type definitions at initialization. Deferring projection features does not authorize removing those imports. Do not remove the shared offscreen infrastructure or the independent startup/alarms before proving the replacement.

These are review findings. A.4 owns final dispositions. A.3 must resolve evidence gaps for original files, partial coverage, project ownership, real grant persistence, notification and deletion semantics, and full discovery on a fresh archive.
