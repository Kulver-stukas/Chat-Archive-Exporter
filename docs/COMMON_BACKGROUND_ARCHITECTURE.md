# Common background architecture - 0.2.3 rev.4

> **Scheduling update — 2026-12-08.** This is the rev.4 design checkpoint. The accepted [0.2.2 roadmap](development/0.2.2-architecture-completion-roadmap.md) places common monitoring in rev.13 after scoped storage/writer, CSD and common capture/jobs. Keep the documented observation, deadline and safety semantics; do not replace mature ChatGPT policy with a weaker polling-only implementation.

Baseline: rev.3 / 0.2.2.11, commit `137b7a1be0d099d18cf3bacfa1a4c75fe2f8dd93`. Provider observations, controller policy and presentation have separate owners. Rev.4 adds independent Current subscriptions and passive request metadata observation. Vault v2, provider host access and the Memory exclusion are unchanged; `webRequest` is the one added general permission.

## Responsibilities

| Layer | Responsibility |
| --- | --- |
| `providers/*/activity-profile.js` | Read a bounded local snapshot on request. Describe route/sidebar activity and, where implemented, latest-turn signatures and streaming observations. No timers, listeners, messaging, API requests or UI mutation. |
| `lib/tab-activity.js` | Own the observer lifecycle, separate Worker monitor authorization and expiring Current leases, sampling, quiet interval, hidden-tab limits and normalized hint delivery. `sync-watch.js` is only its common bootstrap. |
| `lib/current-conversation.js` | Own read-only refresh policy for both Current UIs, independently of monitor/Vault state. |
| `lib/activity-hub.js`, `lib/network-activity.js` | Validate actual-tab routing, deliver hints independently to Current/monitor, and observe only provider-classified request metadata. |
| `contracts/background.js` | Validate the versioned semantic vocabulary. A hint can request verification; it cannot authorize a write or prove deletion/restoration. |
| `lib/background-host.js` and `worker.js` | Route messages from same-extension, top-level provider scripts using the actual tab provider. Write-authorizing commands remain UI-only. |
| `lib/background-activity.js` | Authorize polling-provider subscriptions through verified account/organization status. Coalesce bursts, keep heartbeats passive, respect persisted retry deadlines, stop subscriptions on explicit pause and prevent late enables after pause. |
| `lib/background-services.js` | Supply verified transport, directory binding, storage, alarms and short best-effort wake timers. Construct controller ports from passive provider profiles. |
| `lib/background-monitor.js` | Own durable polling queues, deadlines, enrollment, retries and cancellation. API observations and the archived index determine eligibility. |
| `lib/sync.js`, `lib/legacy-background-inventory.js`, `lib/legacy-library-scan.js` | Retain the accepted ChatGPT workflow as explicitly identified compatibility controllers. Their scheduling and lifecycle algorithms have not been generalized in this revision. |
| `lib/workspace-snapshot.js` and Common Vault Writer | Perform verified normalized capture and guarded storage. The same scope, directory, local-edit, revision and resource-coverage protections apply. |
| `ui/widget.js`, `ui/polling-monitor.js` | Present scoped Worker state and submit explicit user commands. The content bridge no longer removes the legacy button; the widget owns suppression. |

The manifest and common tab bootstrap compose the provider bridge, passive activity profiles, common observer and common UI. Adapters do not decide to inject or start a monitor. Observer sampling begins after either the Worker approves an already-enabled monitoring scope or an eligible Current UI obtains a short read-only lease. Each subscriber controls only its own lifecycle.

## Observation capabilities

ChatGPT uses local page sampling, not an implemented server event feed. Its existing selectors and policy are preserved: sample every 3 seconds when visible and 10 seconds when hidden; retain pending hidden responses within existing bounds; use a 12-second local quiet interval when the Stop control is absent. The Worker receives identifiers, small signatures and flags, never message text. The compatibility port maps typed observations to the existing controller's metadata verification path.

Claude exposes navigation/sidebar hints plus **request lifecycle hints** for the completion POST verified in the supplied HAR. The passive profile maps start, successful HTTP completion and failure to a common event. The common browser observer uses `webRequest` without body/header access, blocking or page hooks. HTTP completion is not a verified answer: Current rereads the API, and monitoring retains completeness/revision/settlement checks. Claude DOM conversation selectors remain unsupported (`conversationSignals:false`). The capability reports `liveSignals:'network_and_navigation_hints'` and `conversationCompletion:'api_verified'`, not SSE-body decoding. A missing event does not prove unchanged content; periodic fallback remains.

Hints never enroll an old untracked conversation, choose a Vault or infer deletion. They cannot clear server cooldown or replace queued capture work. Account/organization is obtained from the actual verified tab status, never from a hint payload. Inventory and capture revalidate scope independently before writing.

## Deadlines and recovery

The rev.2 field report shows ordinary scans about 180 seconds apart despite a 120-second policy. Inventory took about 2 seconds; recorded lag was consistently about 58 seconds. The fixed one-minute alarm retained its own phase, while `nextScan` was computed after inventory completion. Its second tick arrived slightly too early and work waited for a third tick. Settling rechecks similarly took about 120 seconds rather than 60.

Rev.3 creates a one-shot alarm for the persisted next work deadline. Normal inventory is due 120 seconds after the preceding inventory finishes; unsettled revisions request a 60-second recheck. Before long I/O, a recovery alarm is armed. The controller replaces its own recovery alarm after work completes, preserves an already earlier independent deadline, and repairs missing alarms on Worker startup. No alarm needs a delay shorter than 60 seconds, retaining Chrome 116 compatibility. A short timer can improve response while the Worker is alive, with the durable alarm always available as fallback.

Pending captures retain a persisted minimum one-minute yield. One tick handles one workspace and at most one capture; workspaces are selected by oldest attempt. At most 200 candidates are queued from up to 10,000 observed rows. Browser sleep, discarded tabs, server retry delays, incomplete inventories and backlog can extend the actual delay.

Activity hints are coalesced by semantic state. A response start and completion are distinct even when fewer than 15 seconds apart; ordinary workspace bursts remain coalesced. Failed requests do not accelerate polling. Hints can request an inventory check after a short debounce, subject to at least 60 seconds between inventory checks. The 60-second minimum age of a positively observed API revision remains unchanged. Streaming hints and ordinary heartbeats do not accelerate polling. Cooldowns from inventory/capture and from activity identity checks are durable; the subscription preflight respects them after Worker restart.

## Evidence and presentation

Monitor reports inventory duration, capture duration, scan lag, scheduled next work, and bounded recent scan/failure histories. Activity diagnostics add a count, last signal and up to 24 signal metadata rows: time, entity, reason and streaming flag. They omit conversation IDs, signatures, titles, text and paths. The current inventory-change log remains a comparison against the archived index, not a chronological provider event stream.

Supported Claude polling operations remain verified save/update, project movement and archive/unarchive. Automatic remote deletion/restoration, independent document/resource lifecycle and automatic original downloads are not implemented. Inventory omission, including a change in observed count, does not move local content into Trash.

## Acceptance and remaining work

Exact validation results and browser limitations are recorded in `release-notes/v0.2.2.12.md`. Existing runtime baselines remain immutable; rev.4 adds a separate reviewed delta and explicitly records the added request-observation permission.

Remaining work: validate same-route request signals and Current freshness in authenticated UAT; migrate legacy policy into common controllers with behavioral parity; add verified lifecycle evidence before remote deletion/restoration support; implement a revision-aware native document model before capturing Frame artifacts. Authenticated browser tests on actual Claude and ChatGPT accounts are required before operational acceptance.
