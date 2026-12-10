# Claude provider API research — RES-0001 and RES-0002

**Date:** 2026-12-10  
**Status:** developer handoff; empirical observations, not an implementation or release gate.  
**Scope:** Claude account personalization, native Artifacts and generated files.  
**Code comparison:** `dev/v0.2.2-rev9-capability-contract`, manifest 0.2.2.35; `providers/claude/api.js` blob `70a7cb35d51ee455370a9d95e452b98e70613f9f`, `normalize.js` blob `1acaf83635909791891575b0db7820c57cfd6936`, `capabilities.js` blob `6349faca03dd9406b0da761a4ffa0a396b361ae0`.  
**Design references:** [Provider Capability Contract v1](../specifications/provider-capability-contract-v1.md), [runtime evidence and signals](../specifications/runtime-evidence-and-signals.md), [Common Structured Document](../COMMON_STRUCTURED_DOCUMENT.md), #29, #31, #32, #34.

## 1. Evidence boundary

Two independent task packages from the CAE Provider API Research project were reviewed: RES-0001 — Claude Account Personalization and RES-0002 — Claude Artifacts and Generated Files (reports, mappings, evidence JSON, declarations, test matrices, contract-gap notes, structural projections and probes). Both were executed 2026-12-10 using an operator-designated Chrome Testing profile and test account; account designation is operator evidence, not independent identity attestation. RES-0002 observed the Free plan. CAE 0.2.2.35 was disabled before and after both experiments. No independent live replay was performed during preparation of this handoff.

Evidence IDs below refer to the research packages, retained by the maintainer. This document records the minimum transferable facts and limitations; it does not reproduce raw traffic, real account/resource IDs, private profile values, signed locators, Memory, or credentials. Probes and structural projections are research inputs, not production code or verbatim API fixtures. OBSERVED means reported direct browser/probe observation; INFERRED means interpretation; UNVERIFIED/UNAVAILABLE do not mean globally unsupported. All future CAE admissions still require verified scope, implementation tests and authenticated UAT.

### Developer decision summary

- Personalization: implement a narrow account-profile read in the existing configuration snapshot path; do not add a second engine or write API. This is an incremental improvement independent of the later resource model, when the current maintenance schedule allows it.
- Artifacts: preserve identity, revision metadata, placement and representation evidence; do not claim access to source or historical bytes.
- Generated files: a conversation-scoped original-byte read is confirmed for CSV/PDF, but a stable file UUID and a complete discovery-to-read chain were not established. Validate the existing Wiggle inventory linkage and scoped locator before enabling downloads.
- Do not promote complete coverage, clear #29, alter Vault format, or bypass the current Writer/Semantic Core migration gates based on these reports. No confirmed new feature ID or contract extension is required. Keep research findings separate from installed implementation support.

## 2. RES-0001 — account personalization

### 2.1 Confirmed read and controlled UI changes

| Operation | Result | Interpretation | Evidence |
| --- | --- | --- | --- |
| GET `/api/account_profile` | 200, application/json; charset=utf-8 | Same-origin authenticated read also works after Settings is closed and after reload | RES-0001-E003,E010 |
| UI Instructions for Claude save | PUT `/api/account_profile`, 200 | Independent GET returned a synthetic marker in `conversation_preferences`; original value restored, UI/read verified after reload | E002–E005 |
| UI work-function change | PATCH `/api/account/settings`, 202 | Independent GET confirmed `work_function` changed; restored value verified after reload | E006,E010 |
| GET `/api/account/settings` | 405 | Not a confirmed read route | E009 |

The two mutation routes are observations of ordinary UI behavior, **not CAE operations**. Mutation bodies were not collected because the inspection tool could expose sensitive headers. Read-after-write, not HTTP 200/202 alone, establishes persistence. There is no reason to reproduce the writes in CAE.

### 2.2 Field mapping

Semantic targets below are not new production field names.

| Provider field | Observed type/value shape | CAE semantic target and admission |
| --- | --- | --- |
| `conversation_preferences` | string | User-authored account instructions; confirmed mapping. Preserve exact text, including whitespace; distinguish empty, absent, null, invalid type. |
| `work_function` | string | User profile/work-function preference; confirmed mapping. Do not hardcode current UI enum or substitute a default. |
| `conversation_preferences_cloud_max_chars` | number (32768 observed) | Constraint metadata, optional; not instructions. Do not assume universal limit. |
| `conversation_preferences_over_cloud_max_chars` | boolean | Limit indicator; not content or coverage. |
| `locale` | string | Observed locale metadata only; exact UI semantics unverified. Not voice spoken language. |
| `cowork_global_instructions` | null observed | Candidate Cowork configuration; semantics and non-null representation unverified. Do not infer absence or substitute conversation preferences. |
| `cowork_instructions_union` | boolean | Candidate Cowork metadata; semantics unverified. |

RES-0001-E007/E008: preferred form of address and Voice Style changed and persisted after reload; server vs local ownership and read API unknown. Full name was visible but not experimentally mapped. Voice Speed has a localStorage key clue (`claude-voice-speed`); not changed, so no verified UI mapping. Appearance/accessibility controls and feature toggles are distinct categories, not user-authored persona. Named text-response styles, workspace/admin settings and Cowork-specific settings remain unverified. The unqualified account-profile route suggests account ownership but does not establish cross-organization behavior. All modified settings were restored. Memory remained outside scope.

### 2.3 Integration point and proposed acceptance

Existing `providers/claude/api.js` `snapshot(expected)` (exported as `getWorkspaceSnapshot`) obtains identity, organization/plan, owned active project instructions and skill metadata. It reports `coverage.personalization: 'unavailable'`; there is no account-profile read. `providers/claude/capabilities.js` already declares `configuration.account` and `configuration.workspace` implemented with their existing evidence; RES-0001's research declaration deliberately uses unknown/partial and must not replace those installed declarations.

- Add a narrowly allowlisted account-profile read under existing `checked(expected, ...)` scope verification; use existing transport/diagnostics, context cancellation and typed failure behavior, no additional permissions or mutation hooks. Account-level ownership must remain distinct from workspace-local archival placement; check same-account/different-organization handling without cross-account leakage.
- Map verified instructions and work function into the existing normalized configuration contract after checking its actual field layout. Consider locale/constraint metadata separately; leave Cowork, preferred name, styles, voice and other unverified values explicit gaps. Avoid collecting whole profile payloads or account/project Memory; never persist raw profile object.
- Treat a confirmed string (including an observed empty string) separately from missing/null/malformed fields. A failed optional read must not discard previously verified settings, claim an empty configuration, or manufacture completeness; preserve existing retry/scope-change behavior. Successful profile read is partial personalization coverage, not exhaustive account/workspace configuration.
- Tests: populated exact multiline instructions; empty string; null/absent/wrong-type fields; unknown enum string; locale vs voice language; 401/403/429/405, non-JSON 200 and cancellation; account switch/stale response; previously archived settings preserved after partial failure. Include authenticated read without Settings open and a normal workspace snapshot export; verify no Memory fields and no writes to provider. Only update implementation evidence after tests.

Illustrative **synthetic provider-shaped** input for a normalizer unit test (constructed, not a captured response):

```json
{
  "conversation_preferences": "Synthetic user instructions\nSecond line",
  "work_function": "Researcher",
  "conversation_preferences_cloud_max_chars": 32768,
  "conversation_preferences_over_cloud_max_chars": false,
  "locale": "en-US",
  "cowork_global_instructions": null,
  "cowork_instructions_union": false
}
```

Use adversarial variants where the instructions property is absent, null, empty or numeric. The original account-profile probe collapses some missing/wrong-type distinctions into null; do not copy it as the production normalizer.

## 3. RES-0002 — native Artifacts and generated files

### 3.1 Conversation and resource discovery

| Observed operation | Result | Limit / development implication |
| --- | --- | --- |
| GET `/api/organizations/{org}/chat_conversations/{conversation}` | 200 JSON; four fixture conversations, 4/2/2/2 messages | E005: tested basic detail URL, not the complete current CAE query variant with tree/rendering parameters. Known conversations only. |
| `chat_messages[]` | uuid, sender, index, text, parent_message_uuid; attachments[], files[], sync_sources[] | E005: attachments/files arrays empty for all four fixtures, despite generated-file cards in F1/F2. This is not verified absence. |
| GET `/api/organizations/{org}/user_artifacts?limit=30&offset=0&include_latest_published_artifact_uuid=true` | 200, artifacts: [], next_cursor: null | E004: UI /artifacts showed A1/A2. Scope, filter and pagination semantics unknown; do not advance absence. |

The first parent ID in the linear test tree did not match returned messages; preserve unresolved root/external relation rather than converting it to null. Current leaf matched final returned message in the tested fixtures only; alternate branches not verified.

Existing CAE already reads a more detailed conversation route in `detailPath`, uses `wiggle/list-files?prefix=` for conversation files, and calls both `/api/frame/artifacts?rel=all&limit=100&org={org}` and `user_artifacts` in `libraryInventory`. The research did **not** test `wiggle/list-files` or independently verify the frame catalog, its pagination, or the exact CAE detail query. Compare them against the retained fixtures before changing discovery. The current Wiggle list filters paths, groups artifact components and emits metadata-only records, not downloadable originals. Do not discard these records because message files[] is empty.

### 3.2 Native Artifact metadata / revision evidence

A1 Markdown Artifact was edited; same public-facing vanity locator appeared in two assistant messages. Internal artifact identifier and vanity locator are different namespaces; private visibility was observed (public-facing URL does not imply public access). A2 HTML/SVG Artifact was separately created. Both were rendered via iframe.

| Provider path | Observed | Semantic mapping |
| --- | --- | --- |
| GET `/api/frame/{artifact_id}` with UI-originated query context | 200 JSON (E006,E007) | Frame metadata read, not an established context-independent source retrieval. Query key names observed include org/via/bk/actor/vt/rw; values excluded. Do not fabricate tokens or reproduce unverified access context. |
| `title`, `kind` | string; kind authed | Display/access metadata; not ownership/identity proof |
| `ver`, `history[]` | string, array of opaque strings | Candidate revision/build IDs; A1 two IDs, current ver equals history[0]; A2 one. Do not infer chronological ordering beyond observed relation or equate build/version ID with immutable content. |
| `last_edit.conversation[]` | array of conversation IDs | Observed provenance/placement candidate; A1 linked test conversation; not exhaustive placements |
| `files[].path`, `files[].contentType` | string locator, text/html | Representation/component descriptor; not proof of downloaded source, stable identity or original bytes |
| `created_at`, `updated_at`, `simpleVersions`, `seq` | strings, boolean, number | Preserve as scoped metadata; semantics/order not established |

Rendered frame URL on claudeusercontent.com contains current ver in its path (E006/E007); this is rendered representation evidence, not original source. A1 export menu showed HTML/Markdown/PDF and Markdown export clicked (E010); local download completion and bytes/hash were not verified. Source HTML/Markdown and historical full content were not independently obtained.

Negative results: frame without query context 404; candidate `/api/organizations/{org}/artifacts/{id}/versions` with internal artifact ID 404, conversation ID 200 with empty artifact_versions[] (E011); unverified constructed historical frame locator 403 (E012). Do not treat these as verified readers, infer global denial or attempt to bypass restrictions. Obtain exact ordinary UI-originated historical version mechanism if available; keep unresolved revisions without claiming historical document bytes.

### 3.3 Generated files: original-byte retrieval

Observed UI downloads for F1 CSV and F2 PDF; separate explicit GET probes returned bytes from the same observed conversation-scoped locator:

```http
GET /api/organizations/{org}/conversations/{conversation}/wiggle/download-file?path={observed-locator}
```

Natural UI request method was not independently captured. The explicit GET is verified. The path is a locator, not a proven stable file object ID. No independent file UUID or message-level relation was established in the basic conversation response. UI file card supplies placement evidence; conversation-scoped route supplies conversation association. CSV Code view and PDF preview do not constitute a separate extracted-text API.

| Fixture | Result | Verification |
| --- | --- | --- |
| F1 / generated CSV | 200, application/octet-stream, 73 bytes | SHA-256 5496c5e040500697796dba0402227fb75f84fe3b68f172aa00110ba2fef8b33a; expected synthetic bytes reconstructed from UI Code view matched (E008). |
| F2 / generated PDF | 200, application/octet-stream, 1567 bytes | Prefix %PDF-1.3; SHA-256 55b3b3c113a4fac772728eb5ac6e912e0943ec9ca02f9435162d26471678ae3e (E009). No independent expected source hash. |

The report records UI download and probe observations, not independent local disk verification for both files. The hashes are of synthetic research fixtures, not general content invariants.

Existing `resourceRead` in `providers/claude/api.js` validates UUID-backed attachment/file or project-doc and exact placement under checked scope; it does not support Wiggle generated-file reads. `wiggle` already obtains a conversation-scoped component path and size/MIME, but current output is requestable:false, metadata_only. Before implementing a new read branch, verify the list descriptor -> selected object/representation -> UI download locator relationship, including exact conversation, path and revision/metadata; do not simply remove UUID guard or turn all components into originals. Distinguish single-file outputs and multi-component native artifacts. Revalidate scoped discovery before reading; use bounded transport, byte/size checks and safe locator validation; adapt current transfer constraints deliberately. No arbitrary URL, cross-scope path, signed locator persistence, speculative alternate download or permission expansion. Do not promise a file original for unknown identity/representation.

### 3.4 Coverage and remaining experiments

- F3 repeated filename generation blocked by Claude container rate limit (E013); no second object exists. U1 upload tool failed before provider request (E014); no evidence of provider-side upload failure. These are unavailable experimental cases, not unsupported features. Keep A1/A2/F1/F2 in test account for future UAT; no deletion.
- Revisit frame catalog, legacy catalog and detailed tree query against known fixtures; establish per-category pagination and completeness. Confirm exactly what can be discovered without visiting each chat or triggering UI download.
- Test authorized Wiggle list metadata and exact original locator correlation for F1/F2, duplicate name / changed file contents, and uploaded attachment in a separate bounded task. Compare UUID/path/placement evidence rather than names/sizes. Validate actual UI and API bytes/hash where safely possible.
- Establish historical revision retrieval and rendered/source/export differences without constructing unverified routes. UI export representations are not verified original bytes until transfer confirmed.
- Separate follow-up topics: text-response styles, projects/knowledge, Skills, Deep Research and Cowork. No expansion of the current research task is implied.

## 4. Semantic Core / common runtime requirements

| Concept | RES-0002 example | Required invariant |
| --- | --- | --- |
| Object | Artifact internal ID; generated output with unresolved stable identity | Provider/account namespace; keep candidate aliases unresolved. |
| Revision | ver/history candidates | Preserve distinct observed IDs, content availability and unverified ordering. |
| Representation | frame component, rendered iframe, CSV Code view, PDF preview, downloadable file bytes | Never infer original from MIME, extension, preview or a metadata record. |
| Placement | assistant message links, last_edit.conversation, conversation-scoped file locator | Independent of object/revision; current vs historical/uncertain relationships. |
| Coverage | empty files[] / user_artifacts[] while UI has resources | Category/operation-scoped, explicitly partial or unknown; no deletion/absence from contradiction. |
| Outcome | metadata read vs successful byte retrieval vs local commit | Separate discovery, transfer, verified original and committed archive. Preserve prior valid bytes and evidence on partial capture. |

The existing `getChat` marks completeness.resources=false whenever resources exist; `resourceInventoryComplete` is set following successful Wiggle listing. These transitional flags conflate different dimensions. Do not simply set them true or remove resource downgrade protection. Rev.11 should represent identity/revision/representation/placement and unresolved evidence; rev.12 should consume typed discovery/transfer outcomes and category-specific coverage; rev.13 lifecycle policy must use positive evidence and qualifying complete scans, not count or list absence; rev.14 projects these states in shared UI. The Writer remains authority for commit/integrity, not the adapter. These findings inform the existing roadmap; they do not mandate an incompatible schema or a provider-specific common-engine branch.

### Regression and acceptance inputs (proposed, not executed)

| Test | Required result |
| --- | --- |
| A1 two messages, one vanity locator, two history candidates | Preserve both placements and two revision candidates; no false merge of build and content IDs, no fabricated revision bytes. |
| Artifact metadata text/html + iframe + export menu | Separate descriptors/rendered/export options; no verified original until actual validated transfer. |
| Catalog returns [] with next_cursor null while known UI fixtures exist | Incomplete/unknown scope; retain prior verified objects, no deletion. |
| Basic conversation response has files: [] while F1/F2 exist | Resource discovery incomplete; independent verified list/read remains eligible, no downgrade of saved originals. |
| Standalone Wiggle CSV/PDF and multi-component artifact | Distinct original eligibility; only verified scoped single-file locator yields requested bytes. Test expected fixture hash/signature, octet-stream, length mismatch, cancellation, bounded read and stale metadata. |
| Same filename/size with distinct IDs or unresolved path alias | No heuristic dedup or shared receipts; merge only authoritative identity evidence. Preserve all placements. |
| Failed source/read, 403/404/415/429 or malformed/partial inventory | Typed failure for operation/representation; no global unsupported/absence inference; preserve existing archive. |
| Alternate branch / unresolved parent | Preserve topology and explicit coverage limits; no invented root or complete tree. |
| Account/organization switch during discovery or transfer | Reject stale/mismatched evidence; no cross-workspace result or write. |

Test current hooks and normalized contracts with **synthetic provider-shaped inputs** derived from observed field paths, not directly with type-projection wrappers from research attachments. For example, A1 frame-shaped unit fixture may use synthetic literal values for title, kind, ver, history[], last_edit.conversation[], files[].path/contentType, timestamps, simpleVersions and numeric seq. Add explicit missing/null/wrong-type cases. Keep original research evidence IDs in test comments and mark invented fixture values. Probe improvements: validate HTTP/Content-Type before parsing; scope exact fixture and origin (not last arbitrary Resource Timing entry); bound reads and restore temporary interception; do not expose locators or tokens. Never interpret a hash of an error body as a valid file.

## 5. Delivery sequencing

| Work | Proposed location / priority |
| --- | --- |
| Account profile allowlisted read | Existing Claude configuration adapter + snapshot tests, small independent slice when maintenance permits |
| Artifact metadata identity, revisions, placements | rev.11 Semantic Core; #31/#32; #29 regression inputs |
| Generated file original discovery/retrieval and coverage | rev.12 inventory/transfer contracts, #29/#34; provider mapping follow-up before enabling |
| Lifecycle and UI behavior | Existing rev.13–14 common work; preserve prior evidence, report partial metadata and independent transfer outcome |
| Research-only gaps | Deferred tasks, no release-blocking assertion from research alone |

Do not overwrite existing installed capability declarations with research JSON (unknown entries mean unresearched or not attested in these tasks). Merge evidence selectively after implementation and acceptance. Both research packages conclude that the current conceptual vocabulary can express the observed cases; this is not proof that future schema is complete. No new capabilities or code changes are authorized by this document itself.
