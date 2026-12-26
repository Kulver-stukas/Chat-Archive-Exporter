# Chat Archive Exporter · Standalone architecture

Accepted direction, 25 December 2026. Branch `dev/v1.2.2.84-standalone`. This specification supersedes earlier delivery sequences for the 1.2 line. Preserve 0.2.2.88 at 79b98a6 for comparison. The initial preparation commit is bf06351. No Store submission or automatic upgrade.

[UI requirements](docs/development/Standalone-UI-UX.md) · [Release gates](docs/development/0.2.2-architecture-completion-roadmap.md) · [Policy and rebuild](docs/development/vault-rebuild-archive-policy-2026-12-22.md)

## Current test composition

The 1.2.2.84 test ZIP uses the MV3 module worker and the Current host in both popup and panel. Read the active provider through an isolated content bridge. Validate the tab, scope, intent and observation before use. Bind folder selection to the side panel gesture. The writer records the full active path, stages an intent for recovery and requires a verified receipt. Partial exports use a revision-bound selection and never change the Vault. The browser download handoff does not prove that a file was saved. No original binaries or background scheduling in this test.

Policy decisions retain all matching exclusion reasons. Chats inherit group rules, Library objects inherit type rules across aliases and Configuration settings inherit section rules. Keep direct exclusions when a parent is re-enabled. New eligible items inherit current rules. This contract precedes activation in .85–.87.

## Chats test composition · 1.2.2.85

The [Chats increment](docs/development/Standalone-85.md) connects provider inventory and capture through the isolated bridge, a scoped policy and queue controller, IndexedDB storage and Web Locks, alarm scheduling and Monitor. Policy edits serialize with writer admission. Pause invalidates unaccepted references. The worker reconciles a previously accepted automatic stage in its original physical folder before continuing. No UI lifetime owns the queue. The existing Current controller remains independent of enrollment. The existing integration branch and .84 package remain available.

## Historical · Vault Access Manager · .85 rev.1

The worker serializes scoped access checks on enrollment, resume and scheduled work. Verify provider, account, workspace, physical directory and bounded v3 marker before capture. Pause releases the scope reference. Changing directories requires Pause. A saved handle does not guarantee a grant. Restore only enabled scopes. The common v3 writer alone publishes records.

Current opens an ordinary extension tab by explicit user action with a short-lived scope ticket. Reconnect requests permission only on a separate click. For temporary grants keep the access tab open while the panel is closed. Closing all extension pages can interrupt access. Stop capture on loss, retain queued references and recheck on the next alarm. Pause before reconnecting to prevent automatic continuation. No offscreen permission is requested. A native test showed permission returning to prompt even with an offscreen document. Test panel closure and closure of all pages separately before extending this contract to Library or Configuration.

## Boundaries

| Component | Owns | Excludes |
| --- | --- | --- |
| Shell and components | Four primary screens, transient selection, focus, Back, translation, accessible status | Vault versions, browser APIs, provider rules, persistent work |
| Browser bridge | Sender validation, trusted tab, permissions triggered by user gesture, scoped request correlation and reconnection | Decisions based on translated strings |
| Application router | Scope and route validation, lifetime of a single view, stale response rejection | Cross-domain business logic and raw storage |
| Task controllers | Current, Chats, Library, Configuration, Monitor, Settings, Maintenance including Trash | DOM, transport internals, provider endpoint names |
| Provider ports | Provider API, verified account and workspace, declared capabilities, current path, inventory, safe observations | Filesystem and display wording |
| CSD and catalog | Identity, revisions, typed evidence, representations, references and proven aliases | Enrollment and UI visibility |
| Archive policy | Pure, prospective eligibility per item and origin, explicit reasons | File deletion, browser access and scheduling |
| Job controller | Durable admission, checkpoints, cooldown, retry, progress, receipts and recovery | UI lifetime and DOM |
| Storage port | Backend descriptors, typed reads, verification, historical generations and guarded publication | Provider fetching and rendering |
| Common writer | Physical identity, lock ordering, access checks and transactions | Provider-specific policy, UI and index presentation |
| Rendering port | Manual formats and optional read-only Readable Vault projections | Authority to mutate canonical CSD or expand collection |

### Contract v1

The executable definitions live in `standalone/contracts/modules.mjs` and `standalone/contracts/archive-policy.mjs`. Version numbers for messages, policy and disk formats are independent.

1. An intent carries version 1, requestId, screen, action and scope (vault, provider, account, workspace). The host resolves scope from verified context and rejects stale actions. Never accept a path, handle or credential as routing authority. Register only implemented actions. The router supplies a fresh scope check to every controller. Incremental commands must add a validated payload schema and handler together.
2. A reply carries the same requestId, version, screen and a task-specific model. Current returns download/save availability or an accepted, completed or unchanged result. An accepted job may still fail. Never display it as saved before a verified receipt. Convert errors to codes and safe parameters at the bridge. Background work survives view closure.
3. Current calls provider.capabilities(scope), provider.observeCurrent(scope, action, check), storage.descriptor(scope), storage.saveCurrent(observation, context) or renderer.download(observation, context). A disconnected descriptor is read-only. Validate identity, purpose and path at the adapter boundary. Bind operation IDs to transaction receipts, never to a tab alone. Use the same CSD capture for manual and background publication where the selections agree.
4. StorageDescriptor exposes capabilities, safe action IDs, localization keys, confirmation and onboarding steps. The host registers handlers and enforces access and audience. Schema labels are diagnostic only. An alternative backend satisfying the same contract must work without changing screens. Backend-specific maintenance stays behind the descriptor.
5. Policy schema cae.archive-policy.v2 is independent of Vault v2. For automatic work resolve a canonical ref, read the current scoped policy and local activation, evaluate before queueing, again on execution and before each transfer or reuse. Recheck under the writer guard. A policy change invalidates pending plans. Reconcile already accepted writes against their original durable pin. Resume never redirects them. Manual actions use a distinct authorized path.
6. Monitor derives healthy, working, waiting, paused, attention and failed from typed evidence. Automatic retries carry a deadline. Only actionable failures ask the user to intervene. Saved, excluded, unavailable and partial are independent. A scan timestamp or an empty queue cannot establish publication.
7. A missing capability disables only its action. Changing workspace clears stale views and selection. Reject stale revisions on Apply and reload current policy. Mutual exclusion between writers, receipt verification and identity checks remain mandatory on every backend.

## Verification and delivery

The development tree still contains the integration shell. The modules in standalone/ are staged separately and are not loaded by the .88 manifest. A release requires a dedicated composition and both install ZIPs must exclude legacy paths. A new writer must open a fresh root and reject unrelated or old content before writes. Never infer ownership from names. Do not mix old subscriptions, alarms or pending queues with new activation.

Run the standalone tests in tests/ plus the complete native suite. Require a replaceable storage test, provider fixtures without the old writer, no direct chrome or storage calls in UI, disconnected export, real packaged MV3 startup, dependency inspection, restart and a cold reconstruction test. Test components with synthetic sources and acceptance with both providers. Missing UI features are explicitly unavailable until their designated increment.

## Vault access · .85 rev.2 (supersedes rev.1)

Reuse the .88 behavior before changing a module boundary. Trace the old entry point, state ownership, recovery and regression evidence. Preserve field cases alongside contract tests.

- directory-access adapts CAEVaultAccess and Tools.restoreGranted to the existing Standalone IndexedDB keys. A stored handle is probed passively. Only a Reconnect click can request permission. Confirm the effective permission, exact entry, scope and root before reattachment.
- vault-context and holder adapt the .88 working-v3 branch of VaultContext and offscreen.js. Use one document, bounded Blob metadata checks and serialized per-scope retention. Release on pause or loss. The worker remains authoritative and the holder cannot grant access. The common v3 writer owns publication.
- Restore alarms on worker launch and inspect running scopes after install and startup. Preserve pause and queued references. Never migrate legacy keys, presume a temporary grant persists or require a visible access tab.
- QA-0057B requires actual unattended writes after closing all CAE pages, after relaunch and after in-place reload. Session recovery, OPFS and offscreen presence alone do not qualify.
