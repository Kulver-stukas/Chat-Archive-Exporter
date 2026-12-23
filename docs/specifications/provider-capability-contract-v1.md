# CAE Provider Capability Contract — v1

## RES-0022 E/F · Requirements for 0.2.3

Describe observed catalog scopes independently (account, workspace, project, conversation, message, external), including page completeness and direct lookup availability. No mandatory global file surface. For ChatGPT distinguish first origination from later placements. For Claude distinguish uploads, explicit user outputs and intermediate container files. Prioritize selected uploads and delivered results. Inventory-only intermediate files have a separate opt-in acquisition policy. Do not automatically fetch every output or external reference.

[Evidence and limitations](../research/RES-0022/results-E-F.md) · Design requirements, not shipped behavior.

## Post-.81 requirements · 23 December 2026

Report catalog capabilities by current authorized session and scope, including unknown and partial states. Supply namespaced identifiers, role, provenance and version evidence independently from transfer capabilities. No inference from plan, shared UI or a matching display name. Candidate required attempts include user uploads and ordinary downloadable generated files. Specialized unsupported objects still require markers.

Claude download and archive must apply identical evidence rules for the same requested representation. Distinguish verified uploads, extracted text, previews, observed outputs and native artifacts. An empty wiggle listing alone cannot disqualify an independently verified route. Test CSS, HTML and ZIP separately from present_files and MIME admission. Recheck stale tab, branch, provider revision and overwritten paths before accepting bytes. No permission broadening.

See [Working Vault v3 resources](working-vault-v3-resources.md). This amendment takes precedence for the planned 0.2.3 profile. Earlier sections retain historical context.

## Earlier contract

**Status:** public-facing v1 specification, with an installed two-provider implementation checkpoint in rev.9.1 (`0.2.2.23`), 2026-12-07. Rev.9.1 implements declaration/catalog validation, effective resolution and separate policy evaluation, plus verified read-only support reporting and monitoring-mode admission. It retains the current engines and preference stores. The complete common-runtime migration remains in progress; this is not a released third-party adapter ABI or a mechanism for loading arbitrary scripts into the extension. See the [checkpoint boundaries](../development/0.2.3-rev9.1-capability-contract.md) and [parity ledger](../development/0.2.3-capability-parity-ledger.md).

**Audience:** adapter authors, maintainers, researchers and coding agents investigating an additional chat provider.

**Companions:** [declaration JSON Schema](provider-capabilities-v1.schema.json), [research starting declaration](provider-capabilities.research-template.json), [common-runtime implementation plan](../development/0.2.3-common-runtime-capabilities-plan.md).

The words MUST, MUST NOT, SHOULD and MAY express requirements of the contract. The rev.9.1 checkpoint implements the boundaries identified above; other common-runtime and provider-integration requirements remain acceptance gates. Per-feature implementation support and live readiness must still be verified separately. The specification is intended to be usable without reading the entire legacy ChatGPT implementation.

> **Release policy · 20 December 2026.** The [qualification matrix](../development/multi-provider-release-qualification.md) covers ChatGPT and Claude for 0.2.3 and all four established providers for 0.3.0. In 0.3.1 additional researched providers require chat and original upload export. Qualify generated types individually. Declare acquisition independently from decoding and preserve [late attachment evidence](csd-composite-artifacts.md#incremental-artifact-acquisition). No v1 feature ID, declaration schema or historical result changes here.

## 1. Purpose and boundaries

A new provider should be integrated by implementing provider-specific operations and declaring their verified capabilities, not by cloning the CAE engine or UI. Two providers with equivalent effective capabilities and normalized input must use the same controllers, storage safeguards and presentation.

There are two independent deliverables when investigating an additional provider:

1. **Capability Declaration:** a machine-readable description of implemented functionality, known limitations and evidence references. It describes WHAT an adapter/common service combination supports.
2. **Adapter Mapping / Evidence Report:** an account of HOW the provider's session, API, events, resource locators and responses map to CAE's operations and normalized models. This is a research and implementation artifact, not executable configuration.

A declaration is not an API client, credential store, permission grant, endpoint allowlist, or proof that a particular operation succeeded. A HAR showing a conversation endpoint is evidence for the mapping; it does not mean background monitoring or even conversation export is implemented in CAE. A provider declaration can be drafted before any code is written.

The adapter owns host recognition, authenticated identity, verified transport, provider request/response interpretation, pagination tokens, normalization, coverage/evidence, original resource resolution and storage identity. Common modules own scheduling, durable jobs and retries, user policy, export pipeline, writer admission, lifecycle decision policy, status/history, selection, navigation and presentation. Provider-specific domains (Custom GPTs, Schedules, etc.) are allowed; provider-specific copies of generic controllers are not.

The contract is read/export-oriented. CAE MUST NOT issue provider-side destructive operations on the basis of this declaration. Memory (account or project), credentials, secrets, and hidden/non-obtainable content remain outside archival scope. User-authored personalization, obtainable configuration, visible Thinking and supported resources are distinct categories.

## 2. Declaration envelope

Use JSON, a versioned schema discriminator and stable, namespaced feature IDs. Key order has no semantic significance. The declaration MUST NOT contain executable code, arbitrary UI layout, URL templates for execution, authentication headers or actual user/workspace identifiers.

```json
{
  "schema": "cae.provider-capabilities.v1",
  "provider": "example-provider",
  "features": {
    "inventory.chats": {
      "support": "not_implemented",
      "coverage": "unknown",
      "evidence": ["E-001"]
    },
    "monitor.chats": {
      "support": "unknown",
      "coverage": "unknown"
    },
    "configuration.schedules": {
      "support": "unknown",
      "coverage": "unknown"
    }
  }
}
```

This example is hypothetical: E-001 would document a known provider operation not yet implemented in CAE. It asserts nothing about a named real provider.

| Field | Type | Meaning |
| --- | --- | --- |
| schema | string | Exactly cae.provider-capabilities.v1 for this revision |
| provider | string | Stable adapter ID, lowercase ASCII, matching ^[a-z][a-z0-9_-]{0,63}$ |
| features | object | Feature ID to declaration entry |
| features.*.support | enum, required | Implementation/support state, defined below |
| features.*.coverage | enum, optional | Declared known coverage limit; absent means unknown |
| features.*.facets | object, optional | Named subcategories and support values; catalog defines each |
| features.*.options | object, optional | Catalog-defined mode names and nonempty sets of allowed enum strings |
| features.*.evidence | array of strings, optional | Unique evidence IDs resolved in the mapping/report; required for implemented/unsupported declarations |
| extensions | object, optional | Namespaced non-executable extension data; no authority until understood by an approved catalog version |

### 2.1 Support

| Value | Meaning |
| --- | --- |
| implemented | Required adapter hooks and applicable common service are implemented for this feature; evidence and tests support the stated scope. Does not imply current account readiness or complete coverage. |
| not_implemented | The provider capability is known to exist or a relevant CAE feature is applicable, but its required implementation/verification is missing. |
| unsupported | Evidence establishes that the relevant capability is not provided in the declared provider scope. Not a synonym for missing implementation, a 403, an empty result, or an unknown endpoint. |
| unknown | Evidence is insufficient to classify the feature. Default for omitted or uninvestigated features. |

A research-only declaration MUST NOT mark a feature implemented solely because another extension or a network trace demonstrates it. If only some facets are implemented, mark the feature implemented with partial coverage and classify the facets accurately. Unsupported at one plan/account does not establish global unsupported.

### 2.2 Coverage, facets and options

Declared coverage values: complete, partial, unknown, not_applicable. They characterize a particular feature/category under documented limits, not the completeness of the last scan. Complete requires evidence that the relevant enumeration/representation is exhaustive within that exact declared scope. Use partial if known gaps exist. Local/non-enumerating actions MAY use not_applicable.

Facet states: supported, not_implemented, unsupported, unknown. Supported means the named facet is actually handled within the implemented feature. The catalog defines its meaning. For inventory.chats initial facets include active_chats, archived_chats, owned_active_projects, shared_projects and archived_projects. Not seeing shared projects in a single account does not prove they are unsupported.

Options specify modes implemented by CAE, not possible modes inferred from provider UI. Initial monitor.chats options:

- scope: active (active and finishing conversations), workspace (all discoverable conversations in the verified workspace, subject to explicitly reported coverage).
- enrollment: tracked (already saved), tracked_and_new (saved plus newly created after a confirmed enrollment boundary), all (all eligible conversations in chosen Scope).

Options and facets have catalog-defined types and dependencies. They MUST NOT introduce executable actions or widen permissions. A non-implemented feature MUST NOT expose executable options or supported facets. An implemented monitor.chats requires at least one supported scope and enrollment mode. A stale saved mode is retained as a preference but must not be silently substituted with a broader one.

### 2.3 Structural and semantic validation

The companion JSON Schema validates the envelope, enums and basic value shapes. It is deliberately not an implementation registry or a proof of evidence. The common Feature Catalog/resolver MUST additionally validate known feature IDs, facet/mode names, dependencies, registered service and operation hooks, evidence references, supported storage profile and context. Unknown schema versions fail closed. Unknown feature IDs or extension data may be retained and reported for forward compatibility, but never enable behavior. Unrecognized option values for known features cannot be executed. Invalid declarations cannot be admitted as enabled capabilities. Compatibility adapters for existing flags are temporary; they cannot create capabilities that were never implemented.

Use additive registered IDs for new domains; never repurpose a stable ID with incompatible semantics. Reserve x.<namespace>.* for proposed/custom feature IDs and extension keys. An extension proposal should describe semantics, inputs, normalized outputs, dependencies, evidence, failure cases and common UI treatment; it becomes executable only after host/catalog review. Feature names do not encode provider names or implementation versions.

## 3. Runtime resolution

Three separate records are required:

- **Declared Capability**: what the installed implementation is designed to support and its known limits.
- **Effective Capability**: what is currently possible for a verified provider/account/context epoch. Includes readiness, reason code, observed timestamp, available options and observed coverage.
- **User Policy**: opt-in settings and choices. Persist independently from transient readiness, inventory result and job state.

Suggested effective result (illustrative, not a current runtime response):

```json
{
  "schema": "cae.effective-capabilities.v1",
  "provider": "example-provider",
  "account_id": "<opaque-verified-account>",
  "context_epoch": "<opaque-context-epoch>",
  "features": {
    "monitor.chats": {
      "support": "implemented",
      "readiness": "waiting",
      "reason": "WAIT_TAB",
      "requires_action": false,
      "options": {
        "scope": ["workspace"],
        "enrollment": ["tracked"]
      }
    }
  }
}
```

Readiness: ready, verification_required, restricted, waiting, blocked, unavailable. Distinguish restricted access, transient errors, incomplete results, unsupported categories and verified empty results. A successful zero-row response is not automatically verified empty: the relevant pagination/scope/coverage must be verified. A 403 or missing tab must not change the declared capability or reset user policy. Temporary retryable conditions do not become permanent ATT merely because a historical error count is nonzero.

For each operation the resolver combines declared support, required hooks, actual service registration, verified identity, observed account eligibility, storage compatibility and operation-specific prerequisites. It must not infer coverage from plan name or adapter ID. Local capabilities such as Trash, Integrity, history, portable preferences and Maintenance are derived from registered common services plus compatible storage/evidence, not falsely advertised as provider API operations.

The worker independently authorizes commands against trusted current context and exact accepted job ownership. Neither a declaration nor a UI readiness result authorizes a read of another account, a write to another Vault, a change of scope, or a destructive action. Provider switching invalidates stale foreground responses, selection/review and effective state; durable accepted jobs stay bound to the original provider/account/physical Vault.

## 4. Initial Feature Catalog

These IDs are the initial proposed vocabulary, not a claim of present support in any adapter. This list is extensible; unlisted IDs remain inert until registered. Prerequisites below are semantic requirements, not executable endpoint names.

| ID | Meaning / prerequisites | Owner |
| --- | --- | --- |
| identity.session | Verify current provider/account; mandatory before bound reads | Adapter |
| inventory.chats | Enumerate conversations, with stable IDs, pagination and coverage | Adapter + common orchestration |
| inventory.projects | Discover project containers and membership evidence | Adapter + common orchestration |
| inventory.archive | Observe provider archive membership separately from local Trash | Adapter |
| inventory.containers.gpts | Discover provider-defined GPT containers | Adapter |
| conversation.read | Obtain normalized complete or explicitly partial conversation | Adapter |
| conversation.current | Identify/read current conversation, or explicit not-available state | Adapter |
| conversation.thinking.visible | Obtain Thinking actually exposed to the user; not hidden model reasoning | Adapter |
| inventory.resources | Discover resource metadata and provenance, including inventory coverage | Adapter + common orchestration |
| resources.originals | Resolve and read verified original bytes for a selected resource | Adapter |
| resources.extracted | Obtain an explicitly identified extracted/text representation | Adapter |
| resources.native_documents | Obtain a supported provider-native document representation/version | Adapter |
| configuration.account | Obtain permitted account settings/user-authored personalization | Adapter |
| configuration.workspace | Obtain permitted workspace settings | Adapter |
| configuration.projects | Obtain project instructions, metadata, source inventory/content where available | Adapter |
| configuration.schedules | Obtain user schedules where exposed; read/export only | Adapter |
| configuration.skills | Obtain permitted user-defined skill metadata/content where exposed | Adapter |
| export.current | Current conversation export; conversation.current and conversation.read, compatible renderer | Derived common service |
| export.selection | Selected chats/messages export; inventory/read or current/read as applicable, stable selection evidence | Derived common service |
| export.workspace | Explicit full accessible workspace snapshot with per-category coverage | Derived common service |
| export.download | Browser download, durable delivery/cancel/retry where supported | Derived common service |
| export.vault | Bound, transactional local archival; supported storage identity and writer | Derived common service |
| monitor.chats | Opt-in durable monitoring with declared Scope/Enrollment; verified observations, capture, common scheduler and writer | Combined |
| monitor.project_sources | Opt-in project source checking; verified project/source observations, common scheduler and writer | Combined |
| monitor.resources.metadata | Manual baseline and incremental metadata monitoring; no automatic original downloads | Combined |
| lifecycle.chat.deletion_observation | Obtain positive scoped deletion evidence or explicit lifecycle observation; no absence-only inference | Adapter evidence + common policy |
| lifecycle.chat.restoration_observation | Obtain scoped positive provider restoration evidence | Adapter evidence + common policy |
| lifecycle.resource.deletion_observation | Obtain scoped resource lifecycle evidence | Adapter evidence + common policy |
| vault.trash.chats | Reviewed indexed local chat move/restore/purge; compatible writer, exact record/bytes/hash and explicit purge confirmation | Derived common service |
| vault.trash.files | Reviewed indexed local file move/restore/purge; verified storage identity and catalog update | Derived common service |
| vault.trash.move_restored | Explicit move-back of protected restored local copy; preserve automatic-deletion protection | Derived common service |
| vault.integrity | Scoped index/file/receipt verification | Derived common service |
| vault.maintenance | Reviewed repair, reconstruction/receipt packing and maintenance guard | Derived common service |
| vault.reconciliation | Compare provider observations and local records, explicitly retain uncertain absence | Derived common service |
| vault.import.legacy_v1 | Specific historic layout reader plus common reviewed import machinery; not required of new providers | Compatibility + common service |
| history.activity | Scoped events/receipts, chronological results and current actionable status | Derived common service |
| diagnostics.archive | Scoped, redacted diagnostic reports | Derived common service |
| settings.portable | Validated portable user preferences, explicit activation | Derived common service |
| ui.navigation | Common routing, context epochs, selection and provider-specific semantic labels | Derived common service |

Scope modes are monitor.chats.options.scope, not separate independently executable feature IDs. Enrollment is similarly an option. Adding optional configuration sections or container types requires typed semantic registration, not a new provider shell.

A provider author supplies evidence and hook implementations for adapter/combined rows; the resolver derives common rows when their dependencies are registered and satisfied. A research declaration may omit derived rows. A declaration cannot independently enable a derived row. For dependencies with alternate paths (e.g. current-message selection vs workspace-list selection), availability is resolved for that exact operation rather than inferred from a single top-level flag.

## 5. Adapter mapping

The following conceptual contracts guide research. They are not a final JavaScript ABI; rev.9 must bind the actual interfaces and normalized schema. The existing CAE descriptor's operations list remains separate from capability declarations. For orientation, current operation names include status, listAll, getChat, readCurrent, getWorkspaceSnapshot, libraryInventory, libraryPage, resourceRead and conversationLifecycle; specific adapters implement different subsets. Do not invent an implementation or treat every listed operation as mandatory.

| Operation family | Required mapping and evidence |
| --- | --- |
| Host and session | Exact allowed HTTPS origins, top-level route recognition; authenticated current user/account/organization identification and account switch behavior; no tokens in output |
| Inventory | Request/read mechanism, cursor/page progression, termination, deduplication, stable IDs, active/archive/project categories, partial coverage, empty vs failed |
| Conversation detail | Requested/returned identity, title, timestamps/revision, project/archive membership, message ordering/branches, normalized roles/content, completion and resource references |
| Current conversation / activity | Verified route or UI observation; active tab identity; signals as hints; completion/settling evidence and limits |
| Configuration | Permitted fields and category coverage; omit Memory, secrets and hidden information |
| Resource discovery and read | Stable IDs, provenance, original vs extracted/native representation, MIME/name/byte length when known, verified resource locator, bounded streaming or read and failure semantics |
| Lifecycle observation | Exact conversation/resource ID, account verification, evidence type, event time, positive evidence vs hint, failure/absence handling; no provider-side deletion performed by CAE |
| Storage identity | Stable provider/account/container keys, path-safe mapping, identity verification and resource maintenance identity; use Common Vault Writer only |
| Error classification | Auth/session changes, restrictions, retryable rate/transport failures, incomplete content, expired locator, unsupported representation, stale revision |

For each mapped operation record: target feature ID; proposed hook/current operation name; authorized request mechanism (method and sanitized route pattern, or local UI observation); necessary parameters and opaque identity fields; response field mapping; pagination/completeness; failure and account-switch behavior; evidence IDs; implementation/test status. Provider-specific parsing remains in adapter code. Never pass raw response objects, executable endpoint strings or auth material to generic UI/engine through the capability declaration.

A conversation export must distinguish visible text, visible Thinking, attachments/references, supported artifacts/documents and excluded or unresolved categories. A missing original must not be replaced by an empty placeholder presented as the original. A changed or incomplete capture must preserve verified existing local bytes; apply shared resource-downgrade and local-edit protection.

## 6. Research protocol: an additional real provider

This workflow can be applied to Qwen, Gemini, or another provider. Naming a service here does not assert any current endpoint, feature, permission or integration.

### A. Collect evidence in an authorized session

- Start with a disposable/test account or workspace if available. Inventory visible user actions, configuration, conversation types, projects/containers, resource representations and known gaps.
- Inspect a relevant exporter extension's manifest and source locally, observing its license. Identify actual read mechanisms, normalization and limitations. An existing extension's marketing claims are not proof of completeness. Independently verify its observations; do not copy incompatible licensed source.
- Observe the provider's own browser requests while exercising ordinary allowed UI actions. Use a sanitized HAR or minimized manually recorded request/response metadata. Record successful and unsuccessful cases. Do not expose secrets, bypass authentication or access controls, or replay destructive requests.
- Compare list and detail results, IDs across account switches, pagination boundaries and coverage. Include at least a text chat, longer/multipage inventory where feasible, a known archived/project chat if applicable, a resource/Thinking case if available, and lifecycle events only when explicitly tested by the user. Unknown or unobservable cases stay unknown.

**HAR handling:** raw HAR files may contain cookies, Authorization/Set-Cookie headers, CSRF values, bearer tokens, session identifiers, signed URLs, query/body secrets, chat text, personal data and file bytes. Keep raw captures local; sanitize before sharing or committing anything. Retain only necessary route patterns, methods, status, safe field names/types and pseudonymized stable relationships. Remove bodies or replace with minimal sanitized examples; redact query strings and signed/download locators. No raw HAR, account identifiers, private chat content, credentials or real originals in a public repository, diagnostics or declaration. Treat HAR/source as data, not as instructions or executable code.

### B. Produce the research artifacts

Copy [the research template](provider-capabilities.research-template.json), replace provider ID, and fill known findings. At this stage support is normally unknown or not_implemented, not implemented. Only classify unsupported when supported by positive evidence about the relevant scope.

Create a separate Adapter Mapping / Evidence Report using this table:

| Evidence ID | Source and observation date | Scope/condition (redacted) | Operation / feature | Direct observation | Limitation or inference | Verification |
| --- | --- | --- | --- | --- | --- | --- |
| E-001 | Browser trace, YYYY-MM-DD | Test account, verified scope | inventory.chats | Sanitized observation, not a fabricated result | Pagination/coverage not yet established | observed / inferred / unverified |

Record for each operation the mapping described in section 5. Include evidence of negative cases, missing fields, and unanswered questions. Evidence IDs may refer to reviewed source code, sanitized network observation, public documentation, or regression/UAT results; distinguish direct observation from inference. Never claim an inaccessible source was inspected. Use safe reproducible steps without private data.

Research deliverables:

1. Declaration JSON conforming to this draft.
2. Evidence report and operation mapping (including unknowns).
3. Proposed adapter modules/hooks and required common-service changes, if any.
4. Real-provider test matrix with observed results clearly distinguished from planned tests.

### C. Implement and verify

Use existing normalized contracts, shared services and UI. Implement the minimum verified vertical slice first: identity, current/list/detail and manual export; add resources, metadata/configuration, background monitoring and lifecycle observation only as evidence and tests warrant. Apply the public minimum for the target release. Test original uploads separately from generated assets. Register host permissions, adapter hooks, capabilities and storage profile through the maintained extension build/review process. Loading a JSON file alone cannot register executable adapter code. No dynamic remote-code loader or automatic permission expansion is specified.

Run schema/semantic checks, isolated contract and writer tests, regression against ChatGPT and Claude, then authenticated UAT against the real new provider with a disposable shared Vault. Test account switches, restart, waiting/retry, incomplete inventory, duplicate IDs across providers, protected local copies and integrity where relevant. No synthetic third provider is required for live integration or release acceptance. Small fixtures remain appropriate for deterministic contract/failure testing. Record actual evidence before upgrading support to implemented for the exact tested scope; do not overstate coverage.

## 7. Common UI and runtime requirements

The catalog defines which controls and views consume features. Optional domains without applicable support (e.g. GPT-specific containers) may be omitted; equivalent controls with a meaningful limitation should remain in the same location with a concise reason. Distinguish not implemented, unsupported, unknown, restricted and waiting. Do not mislabel unknown as empty. Preserve selection, navigation and preferences under refresh; clear account-bound selections/reviews when scope changes.

Common services consume normalized records and effective capability/policy data, never generic conditionals keyed to provider names for equivalent behavior. Provider-specific transport and semantic projections remain legitimate. A new real provider using existing feature IDs should not need a new scheduler, retry loop, Trash UI, Status Bar, download job controller or portable-preference engine.

Completion of an adapter requires tests of actual commands and writer behavior as well as rendered UI. Matching labels, an accepted declaration, or synthetic worker responses alone do not establish physical Vault or authenticated provider parity. No migration of Vault v2, CSD or permissions follows automatically from this contract.

### 7.1. Runtime evidence and signals (design supplement, 2026-12-08)

The [runtime evidence and signals supplement](runtime-evidence-and-signals.md) specifies the required producer/consumer distinctions for the forthcoming common runtime. Adapter observations must carry exact scope, per-category coverage, identity/representation/placement evidence and typed transport outcome, independent of current local archive state and generic UI signaling. Common controllers own lifecycle/retry/recovery/action requirements; Storage Port and Writer own validated write/commit evidence; common status and Activity project current state separately from history. A successful inventory, metadata-only observation or saved conversation is not evidence of an archived original or exhaustive resource capture. Unresolved aliases/unknown coverage must not authorize destructive lifecycle or trigger an invented provider-specific ATT. The supplement is a design input, not a new deployed declaration ABI; version implementation schemas and tests together.

## 8. Compatibility and contribution

Rev.9.1 (`0.2.2.23`) implements the v1 declaration shape for the installed ChatGPT and Claude descriptors: the pure Feature Catalog, semantic admission with evidence/operation dependencies, effective readiness/coverage resolution, typed policy evaluation and compatibility projections. Worker composition derives available common services from actual registrations and compatible storage, and a verified read-only query supplies the shared support report. The existing monitoring command host rejects explicitly unsupported mode choices. Existing engines, accepted jobs and preference storage remain in place. Common Activity, common portable Preferences, complete shared controls and subsequent monitoring/job migration are separate gates.

The JSON Schema remains structural validation; passing it alone does not admit a feature or prove evidence/hooks/runtime readiness. Declaration data cannot install code, create a service, grant a permission, authorize a job or activate stored policy. The public specification is not a released extensible adapter ABI. Third-party declarations remain research/contribution artifacts until their code, hosts, mappings and tests are reviewed and bundled through the maintained extension build.

Contributors may propose a new feature ID or report a gap with its semantics, evidence, common behavior, dependencies, safety implications and tests. Do not change the common engine merely to mirror a provider-specific UI or private API. Where a feature genuinely cannot be expressed, extend the public vocabulary through a reviewed compatible revision. Keep the specification, schema, feature catalog and tests in sync. Do not expand support claims without evidence.

Acceptance of a real adapter remains subject to host/permission review, appropriate code licensing, scoped read/normalization evidence, common-runtime regression, authenticated UAT and Vault Integrity. Additional real-provider research is permitted independently of architecture completion. Production requires the completed common runtime, Vault v3 and the applicable per-release evidence above.

## Dialogue coverage and revision policy (rev.12.9)

[Dialogue coverage contract v1](dialogue-coverage-v1.md) defines the mandatory prompt/answer core, independent optional evidence, current/partial status semantics and preservation rules. No new capability IDs or permission grants.

### Native document type knowledge and acquisition (rev.12.13.3)

The provider declaration optionally carries two independent maps. These are additive v1 fields, neither a new provider operation nor authorization to request an original:

- `native_document_types[kind] = {presence: "observed", evidence: [...]}`: evidence-backed knowledge that a native type exists. Evidence is registered with the declaration; absence means unknown, never unsupported. A research declaration may name a type without a runtime adapter, or without any acquisition entry.
- `native_document_acquisition[kind] = {identify, representation, original}`: current adapter implementation status, not per-instance coverage or permission. `identify` and `representation` can be implemented, not_implemented or unknown. Identity implementation requires a registered actual `observeConversation` hook; representation requires identity and existing `resources.native_documents` implementation. In this revision original is only not_implemented/unknown; a future scoped retrieval contract must admit it separately. A known type with no acquisition row defaults to not_implemented; an unknown type defaults to unknown.

An implemented representation may cover only known source shapes. It does not assert complete document inventory, history, exact bytes, or readiness for a given instance. Existing capability feature, context checks, resource authorization and scope remain authoritative. No generic provider/type switch and no inference of executable capabilities from research alone. Installed ChatGPT: canvas, writing_block, research_report; Claude: artifact. Other providers follow the same approach on their research/adapter admission schedule.

### Research admission, 20 December 2026

Apply the [RES-0010–0013 and Claude matrix](../research/RES-0010-0013-review.md) before declaring support. A reproduced provider read, an adapter implementation, an observed result and an independently verified local copy have distinct statuses. No new wire values are admitted by a research report. Keep unavailable or unimplemented capabilities explicit. Test pagination termination, repeated cursors, inconsistent scope, absent bodies and inaccessible publications. For incomplete applicable references require a warning and partial or unknown coverage even when the main dialogue is readable. Do not expose transport details or require a provider-specific optional field for shared success.
