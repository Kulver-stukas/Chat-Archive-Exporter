# Common background architecture - 0.2.3 rev.3

Baseline: rev.2 / 0.2.2.10, commit `5cbfdaa5f91aa18edd41295236c34c69b25d19ee`. Provider observations, controller policy and presentation have separate owners. Vault v2, provider endpoints, permissions and the Memory exclusion are unchanged.

## Responsibilities

| Layer | Responsibility |
| --- | --- |
| `providers/*/activity-profile.js` | Read a bounded local snapshot on request. Describe route/sidebar activity and, where implemented, latest-turn signatures and streaming observations. No timers, listeners, messaging, API requests or UI mutation. |
| `lib/tab-activity.js` | Own the observer lifecycle, Worker opt-in, sampling, quiet interval, hidden-tab limits and normalized hint delivery. `sync-watch.js` is only its common bootstrap. |
| `contracts/background.js` | Validate the versioned semantic vocabulary. A hint can request verification; it cannot authorize a write or prove deletion/restoration. |
| `lib/background-host.js` and `worker.js` | Route messages from same-extension, top-level provider scripts using the actual tab provider. Write-authorizing commands remain UI-only. |
| `lib/background-activity.js` | Authorize polling-provider subscriptions through verified account/organization status. Coalesce bursts, keep heartbeats passive, respect persisted retry deadlines, stop subscriptions on explicit pause and prevent late enables after pause. |
| `lib/background-services.js` | Supply verified transport, directory binding, storage, alarms and short best-effort wake timers. Construct controller ports from passive provider profiles. |
| `lib/background-monitor.js` | Own durable polling queues, deadlines, enrollment, retries and cancellation. API observations and the archived index determine eligibility. |
| `lib/sync.js`, `lib/legacy-background-inventory.js`, `lib/legacy-library-scan.js` | Retain the accepted ChatGPT workflow as explicitly identified compatibility controllers. Their scheduling and lifecycle algorithms have not been generalized in this revision. |
| `lib/workspace-snapshot.js` and Common Vault Writer | Perform verified normalized capture and guarded storage. The same scope, directory, local-edit, revision and resource-coverage protections apply. |
| `ui/widget.js`, `ui/polling-monitor.js` | Present scoped Worker state and submit explicit user commands. The content bridge no longer removes the legacy button; the widget owns suppression. |

The manifest and common tab bootstrap compose the provider bridge, passive activity profiles, common observer and common UI. Adapters do not decide to inject or start a monitor. Observer sampling begins only after the Worker approves an already-enabled monitoring scope.

## Observation capabilities

ChatGPT uses local page sampling, not an implemented server event feed. Its existing selectors and policy are preserved: sample every 3 seconds when visible and 10 seconds when hidden; retain pending hidden responses within existing bounds; use a 12-second local quiet interval when the Stop control is absent. The Worker receives identifiers, small signatures and flags, never message text. The compatibility port maps typed observations to the existing controller's metadata verification path.

Claude currently exposes **navigation and sidebar activity hints only**. The available export fixtures do not contain its live DOM or confirmed response-completion selectors. Its profile therefore has `conversationSignals:false`; the background capability explicitly reports `conversationCompletion:'unsupported'`. A navigation or changed list may request an earlier API inventory check. A response changing within the same route still relies on polling. A missing DOM signal is not evidence that a conversation is unchanged.

Hints never enroll an old untracked conversation, choose a Vault or infer deletion. They cannot clear server cooldown or replace queued capture work. Account/organization is obtained from the actual verified tab status, never from a hint payload. Inventory and capture revalidate scope independently before writing.

## Deadlines and recovery

The rev.2 field report shows ordinary scans about 180 seconds apart despite a 120-second policy. Inventory took about 2 seconds; recorded lag was consistently about 58 seconds. The fixed one-minute alarm retained its own phase, while `nextScan` was computed after inventory completion. Its second tick arrived slightly too early and work waited for a third tick. Settling rechecks similarly took about 120 seconds rather than 60.

Rev.3 creates a one-shot alarm for the persisted next work deadline. Normal inventory is due 120 seconds after the preceding inventory finishes; unsettled revisions request a 60-second recheck. Before long I/O, a recovery alarm is armed. The controller replaces its own recovery alarm after work completes, preserves an already earlier independent deadline, and repairs missing alarms on Worker startup. No alarm needs a delay shorter than 60 seconds, retaining Chrome 116 compatibility. A short timer can improve response while the Worker is alive, with the durable alarm always available as fallback.

Pending captures retain a persisted minimum one-minute yield. One tick handles one workspace and at most one capture; workspaces are selected by oldest attempt. At most 200 candidates are queued from up to 10,000 observed rows. Browser sleep, discarded tabs, server retry delays, incomplete inventories and backlog can extend the actual delay.

Activity hints are coalesced. They can request an inventory check after a short debounce, subject to at least 60 seconds between inventory checks. The 60-second minimum age of a positively observed API revision remains unchanged. Streaming hints and ordinary heartbeats do not accelerate polling. Cooldowns from inventory/capture and from activity identity checks are durable; the subscription preflight respects them after Worker restart.

## Evidence and presentation

Monitor reports inventory duration, capture duration, scan lag, scheduled next work, and bounded recent scan/failure histories. Activity diagnostics add a count, last signal and up to 24 signal metadata rows: time, entity, reason and streaming flag. They omit conversation IDs, signatures, titles, text and paths. The current inventory-change log remains a comparison against the archived index, not a chronological provider event stream.

Supported Claude polling operations remain verified save/update, project movement and archive/unarchive. Automatic remote deletion/restoration, independent document/resource lifecycle and automatic original downloads are not implemented. Inventory omission, including a change in observed count, does not move local content into Trash.

## Acceptance and remaining work

Exact validation results and browser limitations are recorded in `release-notes/v0.2.2.11.md`. Existing runtime baselines remain immutable; rev.3 has a separate reviewed delta, including explicit removal of the two former adapter controller paths.

Remaining work: obtain representative Claude page observations for same-route completion; migrate legacy policy into common controllers with behavioral parity; add verified lifecycle evidence before remote deletion/restoration support. Authenticated browser tests on actual Claude and ChatGPT accounts are required before operational acceptance.
