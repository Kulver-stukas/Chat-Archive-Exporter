# CSD artifacts and conversation graphs

**13 December 2026 · Design and acceptance plan** for the [architecture roadmap](0.2.2-architecture-completion-roadmap.md), [12.11–12.12 work](0.2.2-rev12.11-12.12-contract-first-plan.md) and [Vault v3 delivery plan](vault-v3-and-multi-provider-plan.md). The contracts below are implementation targets. Existing schema versions, archive contents, permissions and release criteria stay in force.

**15 December 2026 · Required extension.** Apply the [composite artifact specification](../specifications/csd-composite-artifacts.md) to ordered documents, nested data, multiple representations and sharing boundaries. The [GEM-A4 fixture](../../tests/fixtures/gem-a4/README.md) is mandatory at both storage milestones.

**17 December — local revision and readable projection extension.** Follow [Readable Vault / local revisions](../specifications/readable-vault-v1.md): V3 canonical CSD accepts only coordinated writes; optional MD projection accepts mapped edits and imports typed local alternatives with exact base references, not provider changes. HTML is read-only. Integrity recovery is distinct and cannot silently replace a missing historic generation with current content. Default portable projections remain provider-only.

## Two distinct deliverables

**Conversation Graph Preservation** starts in 12.11. Capture the structure actually observed and authorized for the requested scope. A conversation can have several continuations. Each readable path has an ordered transcript. A normal Current download follows the verified selected path. A user selection narrows the output within that path. An archive that admits more branches must retain their structure and content, including resources, subject to the recorded capture policy.

**Conversation Graph Explorer** follows the four-provider release. Tree navigation, comparison, cross-chat families, Canvas export and research indexes consume the archived data. A provider can satisfy the [current release minimum](multi-provider-release-qualification.md) without exposing its entire history. The common model must still preserve admitted alternatives. A claim of full-tree capture needs separate positive evidence.

### Why this changes 12.11

On development commit `4eef2130` (0.2.2.47), the [ChatGPT normalizer](../../providers/chatgpt/normalize.js) traverses `mapping` backwards from `current_node` or a fallback. The [Claude normalizer](../../providers/claude/normalize.js) follows parents from its declared leaf. The [CSD compiler](../../lib/structured-document.js) receives the resulting branch. It can represent parent links and object occurrences but cannot recover an omitted sibling.

A local synthetic check passed each normalizer a question Q and two answers A and B. With A selected and timestamps held constant, changing only B left the serialized CSD, semantic hash and Markdown identical for both adapters. Selecting B changed the hash. This characterizes the current pipelines on controlled inputs. A provider response containing a mapping does not prove access to all branches, bodies or original files.

## Incremental compatibility

**CSD is CAE's internal JSON representation for arbitrary data connected by typed hyperlinks.** A conversation is one content type. A document, image or future type can use the same addressing and extension rules. Keep a portable, documented format so independent tools can read it offline. The format's expressiveness does not expand what CAE may collect.

Keep a small stable core for format identification, scoped identity, typed elements, addresses and links. Links can target an element of this document or a qualified artifact, revision or element elsewhere. A module interprets the types it understands. A link never grants permission to fetch data or execute code. New optional types can be added independently without requiring every consumer to change. Use stable, collision-resistant type names and declare extension versions separately from core and Vault versions. Adding an optional relation must not require a new core version. An extension cannot redefine existing fields or change the meaning of their absence.

For example, a future annotation module could link a note to a message. A transcript renderer can display the message without opening the note. After an older editor renames the document, the annotation module must still find the note attached to the same message.

| Reader or operation | Expected behavior |
| --- | --- |
| New reader, old document (backward compatibility) | Keep the old interpretation and hash rules. Missing later data stays unobserved. Reading alone never upgrades an archive. |
| Older compatible reader, newer optional extension (forward compatibility) | Skip the unknown meaning or traversal. Continue reading the known content and retain the original element, payload, address, order and links. A linear renderer may ignore a future layout hint without losing the conversation. |
| Unknown requirement for this operation | Degrade only the affected operation. If the selected path depends on an unknown rule, do not invent a transcript or certify completeness. An unsupported core cannot be treated as a compatible extension. |
| Recognized link with an unavailable target | Preserve the unresolved reference and its evidence. A broken required local address or a failed integrity check remains an error even when a consumer ignores a link's meaning. |

**Preserve on write.** Ignoring an optional link is a rule for interpretation. A canonical read–modify–write, provider refresh, checkpoint replay or migration must retain opaque extensions and their targets. If an older writer cannot preserve them or verify the required integrity rules, leave the original intact and report the limitation. An unsupported link may still keep a resource in use. Do not infer that it is safe to purge. A deliberately selected export is a separate projection and may include only authorized, in-scope data.

**Integrity.** Define how the common layer covers opaque data even when a renderer skips it. Keep committed byte integrity independent of semantic comparison. A content-bearing extension must affect the appropriate semantic revision. A presentation hint may leave provider semantics unchanged. If the comparison rules are unsupported, return unknown and preserve the prior revision.

**Baseline and test.** In a synthetic check on `6dd43867`, semantic v2 retained an unfamiliar relation between valid addresses through parse and serialization. An unknown section or semantic version failed validation. An extra top-level field survived but did not affect the semantic hash. These results do not establish general compatibility. In 12.11 define the extension boundary and test both reader directions. In 12.12 and 12.14–12.15 run a new writer → older reader editing a known field → new reader test. Verify the unknown payload and links survive, or the unsafe write is rejected without altering the source. Repeat at rev.15, including an unsupported required rule, a broken link and a selection that excludes the linked content.

## Source fragments and offline interpretation

The [normalization tests](0.2.2-rev12.11-12.12-contract-first-plan.md#normalization-acceptance) for #49 extend preservation to the point where a provider response first enters CAE. The current artifact codec can preserve an optional extension. It cannot recover a fragment discarded before the observation was built.

| Layer | What to retain | What can change independently |
| --- | --- | --- |
| Admitted source | Within the authorized scope, preserve the bounded, sanitized representation of a verified visible fragment, its source occurrence, ordinal, type if safe, provenance and integrity evidence. | A new provider observation can supply a new revision. An offline read leaves the captured evidence intact. |
| Interpretation | Link typed elements to the fragment and record the decoder and rule versions. Keep safe, uninterpreted data addressable when no decoder is available. | A newer local decoder can produce a richer interpretation of the same evidence. Keep its provenance separate from provider history and user edits. |
| Projection | Build Current, selected JSON, Markdown and HTML from the requested path, selection and categories. | A renderer may omit optional presentation hints. For material it cannot display, show a concise in-scope indication at the affected position. Keep technical reasons in diagnostics. |

**Admission precedes interpretation.** Each adapter classifies parts before flattening, including repeated parts and messages with an empty primary text field. Use an allowlist of safe representations. An unknown container name or a text-like field alone cannot establish visibility. Never copy arbitrary JSON, hidden instructions or reasoning, account/project Memory, credentials or private transport URLs. An unsupported fragment grants no permission to follow links or execute its contents.

For each in-scope occurrence distinguish interpreted, safely retained but uninterpreted, unavailable or unsafe to retain, and deliberately excluded. Record only permitted positions and reason codes for omissions. Do not fingerprint excluded payloads or expose other branches in output, counts or notices. A potentially visible loss prevents a positive dialogue claim. An intentional policy exclusion alone does not make eligible dialogue incomplete. Distinguish what was retained from what a particular view can render.

**Offline recovery.** Read a verified copy without a provider, browser state or network. Decode the retained fragment in place in the derived view, preserving its original order, repetitions and links. An unsupported or failed decoder leaves the prior view and source usable. Reading never rewrites an archive, upgrades historical coverage or fabricates fragments missing from legacy Markdown.

### Comparing revisions

| Case | Required decision |
| --- | --- |
| Same admitted content under the same rules | Replay is idempotent. Keep the original integrity evidence. |
| Same source, different normalizer, decoder or hash rules | Verify the original with its recorded rules. Compare under a common supported interpretation if possible. Otherwise report `unknown`. A changed version or digest alone cannot establish a provider edit, recency or authority to replace. |
| Only an admitted, content-bearing fragment changes | Detect the change even when the selected rendering is identical. Preserve the predecessor and apply #43 and #44 before any replacement. |
| Content was unavailable, excluded or previously lost | No equivalence claim about unseen bytes. Keep the limitation and protect any stronger prior observation. |

## One canonical document per independent provider artifact

Plan one canonical `.csd.json` document per independent provider artifact in Vault v3. Use a common versioned envelope with typed content. The logical key includes provider, verified account/workspace, artifact kind and stable provider ID within its actual namespace. Keep revision, occurrence, branch selection and physical placement separate. A path, matching title, timestamp or byte hash cannot establish shared identity.

| Component | Plan for the shared model |
| --- | --- |
| Identity and metadata | Retain scoped logical ID, kind, observed revisions, dates, label and identity evidence. Use local anchors for occurrences. |
| Content and resources | Support conversation nodes, native documents, project records, image metadata, tabular content and verified companions. Preserve a typed relationship to each payload. |
| Relations and provenance | Address a document, revision, node or internal element. Record the evidence and resolution state of each relation. Preserve multiple placements. |
| Coverage and integrity | Keep requested scope, observed completeness and exceptions separate from semantic revision, whole-record bytes and individual resource digests. |

An independently identified Canvas, Writing Pad, report, image, CSV or PDF can own a document. A writing block without independent identity stays inside the conversation. Preserve the accessible inline text of a substantive response even when a linked artifact has its own record. A second occurrence of a known artifact creates another placement. Provider IDs local to one chat stay scoped to that chat unless equivalence is proved.

Structured content belongs in JSON. Prefer **external** verified originals for Vault images, PDFs, tables and audio. Resolve them through the storage boundary using safe relative references, media type, byte count and digest. Changing metadata should not rewrite large binaries. **Embedded** bytes are a possible portable export option pending size, validation and compatibility decisions. An external payload does not create another logical artifact. Operational journals, Writer receipts and rebuildable indexes retain their own contracts.

**Decisions to record before implementation.** In 12.11 settle identifier scope, relation addresses, coverage vocabulary and the mapping from raw observations to the versioned semantic contract. In 12.13 document provider evidence and which branches each capture policy may read. Before 12.15 freeze companion addressing, binary limits, old-reader behavior and the distinction between the public CSD and the editor-owned Vault envelope. Do not widen an existing user's capture scope implicitly.

### Composite artifacts and publication views

Keep the report body, each placement, embedded data, companion bytes and derived views independently addressable. A card, side pane and inline report can present related content. Retain all admitted nested states including inactive tabs and the target of each citation occurrence. Evaluate placement, data, dependencies and actual rendering capabilities separately. A changed inactive dataset affects the dependent comparison even when selected text remains identical.

Keep owner and publication observations scoped to their own authority. An absent panel provides no evidence of an empty set. A link, equal body or matching local ID cannot transfer access or establish the same revision. Prevent cross-scope resolution, cache reuse, weakening and accidental disclosure through projections. Follow the [normative rules](../specifications/csd-composite-artifacts.md) for both provider and offline observations.

### Within a conversation

- Preserve source node IDs separately from message and fragment IDs. Represent roots, observed parent/child edges, ordering where evidenced, accessible bodies, placements, the active node and the evidence selecting it. Retain edited prompts and regenerated answers as alternatives under their evidenced parents. Label Edit or Retry only when the operation is supported by evidence. Sibling position and time alone are insufficient.
- Keep a single canonical record for the scoped conversation. Distinguish a change of active path, a changed alternative, a new provider revision and a new archive observation. A view selection does not create a new provider artifact. Never concatenate siblings into a transcript.
- Validate identity uniqueness, endpoints, cycles, missing bodies and ancestors, declared active path, coverage limits and scope changes. Do not guess the selected branch from the newest timestamp. An unresolved gap on that path blocks positive dialogue evidence. An unrelated broken sibling limits graph coverage independently when the selected path remains verified.
- Treat the full ordered transcript as a projection for a given branch. Limit Markdown, HTML, selected CSD and accompanying files to the requested branch and selection by default. Filter links, labels and attachments too. An exported subset cannot replace a fuller archive. Adding graph support must not silently expand what users share.

### Between conversations and other artifacts

A provider's *Branch in new chat* creates a new conversation identity. Store two independently readable documents. Retain the common prefix in both files to the extent the provider supplied it in each. Never replace it with a pointer to the other file.

```mermaid
flowchart TD
  subgraph Original["Conversation A"]
    Q["Question"] --> A["First answer"]
    Q --> R["Retry"]
    A --> X["Original continuation"]
  end
  subgraph Derived["Conversation B"]
    Q2["Copied question"] --> A2["Copied answer"]
    A2 --> Y["New continuation"]
  end
  A2 -.->|branchedFrom| A
```

For `branchedFrom` record the scoped source conversation, source fork node, corresponding destination node, known revision anchors, evidence and confidence. Record separately the verified common range, prefix comparison and any divergence. Explicit lineage can survive a later edit of the source. Shared text or matching IDs alone do not prove lineage. If the fork point is unknown, preserve that uncertainty. An absent or inaccessible source leaves an unresolved relation. Reading, moving or deleting one chat must not require, mutate or delete the other.

Plan `generatedBy`, `attachedTo`, `references`, `derivedFrom`, `belongsTo` and `supersedes` for supported relationships. Preserve each edge's direction, placement and provenance. Bind targets to authorized scopes. Do not join coincident IDs across providers or workspaces. Missing required payload bytes are an integrity or coverage finding, distinct from an unavailable related chat.

For generation, distinguish the user's prompt, an explicitly accessible generation prompt if supported, the observed operation and the resulting image. Verify the relationship to the correct message and original bytes. Treat rewritten image prompts as unverified until a permitted user-visible example establishes availability and provenance. A field in a raw response alone grants no permission to archive it. Exclude hidden instructions, private tool context, Memory, hidden reasoning, secrets and transport URLs. Never persist an unfiltered provider mapping.

## Observation, persistence and compatibility

1. **Observation.** Record whether the request covers a selected branch or a wider graph. Separately report verified dialogue, admitted topology and bodies, resource references, inventory, original transfers and metadata. Record unknown, partial or positively complete coverage with reasons and bounds. A complete path can coexist with unknown tree coverage and a failed transfer. No inference of deletion from silence.
2. **Versioning.** Build on the [current semantic schema](../specifications/csd-semantic-v2.schema.json). Version changes to semantic fields, link targets and hashing explicitly. The current validator checks local targets and an ordered communication list. Define separate resolution of qualified external targets and an explicit branch projection. Keep earlier CSD, v2 Markdown and checkpoint readers. Never reinterpret an old digest under new rules.
3. **Hashing.** Include every admitted node, its content, evidenced ancestry, semantic order, placements and typed relations in the canonical semantic comparison. Normalize irrelevant map iteration order. An inactive-only edit must change the full graph digest even if the active Markdown is identical. Preserve separate evidence for the selected path, current node, provider revision and captured scope. Keep local path, rendering, clock of capture, link availability and editor-only changes out of provider semantic identity.
4. **Publication.** Extend [dialogue protection](../specifications/dialogue-coverage-v1.md). A differing digest detects change but does not prove recency or authorize replacement. Keep #43 and #44 safeguards. Distinguish verified enrichment, explicit replacement, replay, stale or unordered siblings and weaker observations. Protect prior evidence and local edits. No guessed merge, silent pruning or second writer. A backend incapable of persisting topology reports that limitation on readback.
5. **Migration.** A v2 Markdown file can recover a transcript and legacy evidence. Its graph coverage stays unknown unless supported by independent evidence. Retain the original material and any separate snapshots. Never infer branching from the existence of a predecessor snapshot alone. A scoped provider re-read, if authorized and available, is a new observation. Keep offline conversion usable when it cannot run.

## Acceptance cases

| Case | First check | Expected result |
| --- | --- | --- |
| G01 · Edited prompt and retry | 12.11 | Two continuations and their own descendants survive the admitted graph round trip. Each branch renders in order. No sibling text, file or link in selected output. |
| G02 · Inactive-only change | 12.11–12.12 | Hold Q, A, active node and time fixed. Change only admitted B. Full semantic digest changes, selected Markdown stays identical. Reordering an unordered map alone changes neither. A replay does no redundant work. |
| G03 · Missing evidence | 12.11–12.12 | Exercise fallback leaf, missing ancestor, duplicate ID, cycle, truncated page, attachment-only turn and switch during read. Scope and coverage remain truthful. A path-only observation cannot discard verified alternatives. |
| G04 · Checked publication | 12.12, repeat at 12.15 | Test stale versus proven newer revision, unordered sibling, weaker observation, interrupted checkpoint and restart. Protect verified prior content. Verify persisted coverage, not just the submitted observation. |
| G05 · Resources | 12.13 | One file placed on two paths, a different file on the inactive path, absent original, thumbnail and permitted generation metadata. Validate each placement and byte result. No transfer or disclosure outside scope. |
| G06 · Two independent chats | 12.14–12.15 | Compare explicit fork, unknown fork, coincident IDs, later divergent prefix and missing source. Both files open alone. Rebuild links offline without rewriting either chat. No cascade. |
| G07 · Artifact storage | 12.14–12.15 | Round-trip an independent native document and image plus an inline-only block. Test several placements, corrupt companion, cold reopen, reindex and an annotation. No duplicate logical artifact or changed provider identity from a local annotation. |
| G07 · mandatory [GEM-A4](../../tests/fixtures/gem-a4/README.md) | 12.14 and 12.15 | Run GEM-A4.14 at the contract boundary and GEM-A4.15 on a copied v3 root. Verify the 47-block report, three embedded objects, citations, non-default data, degraded reads and owner/share isolation in both orders. Require separate results. |
| G08 · Substitution | 12.16–12.17 | Record what Gemini and Grok expose. A path-only adapter works unchanged. Reject inferred active leaves, incomplete bodies and unsupported claims. No provider-specific code in common services. |
| G09 · Migration and regression | rev.15 and M0–M5 | Exercise old CSD and Markdown, optional authorized enrichment, offline reopen, user edits and rollback. Verify no invented history. Repeat G01–G08 and compare selected Markdown, HTML and CSD with reviewed baselines. |

The researcher supplies sanitized paired observations and explicit availability limits. The developer turns the cases into regression fixtures and records the schema compatibility decision. The tester checks enabled routes, coverage after reopen and selected-output isolation. Record synthetic and authenticated results separately. These cases guide future standalone QA assignments. They do not claim a passed build.

## After the four-provider release

Develop Tree View, Branch Comparison and prompt/answer diffs, Conversation Family, Obsidian Canvas and optional file-per-message export. Build search and RAG indexes from verified records and anchors. Use verified common history to avoid counting copied prefixes as independent evidence while retaining attribution to each source. All such views and indexes must be rebuildable without changing canonical documents or requiring a separate database to read the archive.

## Authenticated field evidence · QA-0028 (.55)

[Supplement review](QA-0028-Results-Review.md#v07--dialogue-graph-supplement) confirms previewable historical A/B variants coexist with a current linear continuation in a real ChatGPT fixture. Current Markdown (complete and selected) and Tools CSD/HTML contain only the active six-message chain; neither includes A/B. This does not test the existing internal observed_graph acquisition path against authenticated provider data. G01/G02 live acceptance remains open. Qualify the read-only observed graph separately from the current-path exporter; versioned topology persistence and explicit coverage remain required. Do not infer the absence of alternative branches from selected output or use preview navigation as active-leaf evidence.

## Provider-level graph and version evidence · RES-0009

[Results review](../research/RES-0009-Results-Review.md) establishes a plural ChatGPT UI conversation detail and message-targeted version snapshot arrays, independently of the current singular mapping API. Preserve snapshot membership and target scope; do not infer a global tree from independent arrays. Claude tree response contains 15 nodes and three observed leaves; 13 resolved edges and two references to one absent parent. Qualify root sentinel vs missing ancestor. Explicit active leaf confirmed in that response; latest ChatGPT active leaf unverified. Existing CAE bridge/project not executed. Carry paired same-revision adapter checks into RES-0009A / 12.13–15. Keep graph digest and selected projection distinct, preserve unknown coverage, and do not treat same dialogue/prefix as revision ordering authority (QA29-OBS-01).
