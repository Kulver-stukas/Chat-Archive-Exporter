# Common background architecture — 0.2.3 rev.1

Baseline: 0.2.2.7 (`791a260`). Architecture first; capability-driven rollout rather than immediate provider parity. CSD, Vault schema v2 and the Memory exclusion policy remain unchanged.

## Layers

- `contracts/background.js`: versioned `cae.background-event.v1` semantic event contract. Entity, stable scoped identity, action, timestamp, optional parent/project/revision/kind, `hint` versus `observed` evidence. Entity types: workspace, conversation, project, document and resource. Actions include activity, discovery, creation, update, move, archive/unarchive, deletion, restoration, missing and invalidation. Document/resource kinds include report, artifact, canvas, writing block, file, image and source. A hint does not authorize a Vault mutation. An observed deletion/restoration requires explicit lifecycle/event proof. Missing inventory rows never imply deletion.
- `lib/background-host.js`: common Worker routing of commands, startup, alarms, tab arming and hints to registered provider ports. The tab's actual provider and verified Workspace constrain routing; content-script signals have hint authority only. The legacy ChatGPT wire is decoded by its background profile. The generic polling commands are available to polling-backed providers only.
- `lib/background-monitor.js`: provider-neutral durable polling orchestration with injected transport, storage, clock and archive services. Independent Provider × Workspace state, queue, verified pinned directory, enrollment and cancellation gate. New adapters can provide a polling port and progressively implement live event observation and stronger evidence.
- Provider job/background profiles: map logical read operations and provider capabilities to existing API/bridge implementations. ChatGPT retains the accepted `sync.js`/`sync-watch.js` engine behind a compatibility port; Claude uses the generic polling engine. This is a transitional architecture, not yet one common implementation of every lifecycle handler or scheduler.
- `lib/workspace-snapshot.js`: share verified normalized capture, Markdown serialization and Common Vault Writer for manual and polling operations; preserve scope validation, local-edit and resource-coverage safeguards. No separate Claude-specific Vault format.
- `ui/polling-monitor.js`: common Settings and Monitor presentation for polling-backed providers, without provider endpoints or direct writes. Current CSD Developer preview remains separate from archive persistence.

## Claude rollout

Opt in from the verified Claude Workspace: Settings → Chat monitoring → Enable background update → Apply / enable. Enrollment is selected in Side Panel; Popup uses the current/default enrollment (saved + newly created). Existing verified Vault and authorized Claude tab required. No activation during upgrade. An enabled monitor pins the original directory and refuses automatic rebinding. Pause before intentionally selecting another root. Pause waits for an in-flight operation to reach its cancellation boundary; no further commit after pause acknowledgment.

One-minute alarm, inventory scan normally every 15 minutes, one candidate per wake per provider; up to 200 candidates per scan, 10,000 observed rows maximum. Recheck after at least 60 seconds of settling. Require positively observed revision, known project membership and archive state, complete conversation detail and matching revision. Enrollment: already saved, saved plus verifiably newly created after enrollment, or all eligible observed conversations. Incomplete inventory coverage is explicit. Durable state resumes after worker restart when scope/access remains valid; bounded retries/backoff. Deferred candidates are reconsidered on later scans; backlog/cap and persistent failures may delay some conversations.

Supported now: save/update eligible observed conversations, confirmed project moves and archive/unarchive; native report/artifact content only insofar as existing conversation capture supports it. Compare positive observations with archived index, not a provider chronological event stream. Resource metadata only; no automated original downloads, library/project-source scan, independent document/resource creation/deletion, deletion/trash restoration or live Claude watcher. Unknown/partial/stale evidence must not cause destructive writes. Keep existing ChatGPT behavior unchanged.

## Next architectural gates

Move ChatGPT scheduling, lifecycle and resource reconciliation into common services after exact behavioral parity tests; add typed adapter subscriptions and polling observations with coverage/provenance and stable entity/revision IDs. Add verified lifecycle evidence before enabling deletion/restoration, independent report/artifact/file events, asset capture and cross-provider equivalent UI. No inferred deletion, no Memory, no CSD Vault migration in this revision.

## Acceptance

Native regression: 139/139, no failures/timeouts (Node 22.16.0); three new background suites cover contract and host, durable polling and real shared writer with a synthetic provider and filesystem. Chromium synthetic Settings/Monitor and CSD checks passed (2 + 4 scenarios); actual OPFS browser snapshot test could not navigate to localhost because of environment policy. Authenticated UAT in separate disposable Vaults is required before operational acceptance.
