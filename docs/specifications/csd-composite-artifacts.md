# CSD · Composite artifacts and scoped observations

## RES-0022 E/F · Requirements for 0.2.3

For image-only or other tool-backed visible results, capture a first-class reply with ordered slots before text filters. Keep provenance separate from the displayed role. A missing generator title or dalle flag alone does not establish invisibility. Preserve evidence for ambiguous blocks without revealing hidden tools. Test bare and mixed results, multiple objects, edited variants, visible failure and negative controls.

For mutable documents, retain bounded authorized source snapshots and typed operation evidence with base, order, message, variant and outcome independently of tool-log display. Keep reconstructed versions distinct from bytes observed later. Stop replay on missing base, ambiguous edit or incompatible branch. Preserve last verified state and unbound observation separately. No executable replay, raw tool logs or dependence on future Editable Vault (#66).

[Evidence and limitations](../research/RES-0022/results-E-F.md) · Design requirements, not shipped behavior.

## Post-.81 requirements · 23 December 2026

CSD is an internal, developer-documented format. Preserve the ordered Dialogue Spine and typed occurrence slots before flattening. An object may be a native component without a downloadable file. Retain message, variant, slot, available kind and name, evidence, acquisition status and reason. An inline marker survives conversion. If only conversation-level evidence exists, report that gap without inventing a position.

For ChatGPT inspect content.parts and metadata.model_dil_v2 before using fallbackMarkdown. Preserve permitted declarative source and SVG separately from fallback text, with explicit fidelity gaps for missing layout or controls. Distinguish authored defaults from ephemeral clicks. Keep fenced examples as code. Unknown types retain bounded allowlisted evidence for offline reclassification, never raw API envelopes, credentials, Memory or arbitrary executable behavior.

Record later discoveries as independently hashed supplements to the evidenced observation. Revalidate provenance when binding a placement. A flat historical export alone cannot establish a lost object's identity. Maintain separate discovery, acquisition, fidelity and dialogue coverage. No silent extension of the semantic v2 hash by ignored top-level fields.

See [Working Vault v3 resources](working-vault-v3-resources.md). This amendment takes precedence for the planned 0.2.3 profile. Earlier sections retain historical context.

## Earlier contract

**15 December 2026 · Required design for rev.12.14 and rev.12.15 · #31, #26, #43, #44, #49.** This extends the [CSD artifact contract](../development/csd-artifacts-and-conversation-graphs.md) and its incremental compatibility rules. It defines observable behavior for the next encoding. The [semantic v2 schema](csd-semantic-v2.schema.json), its hashes, accepted checkpoints, current permissions and Vault v2 authority remain unchanged. Freeze the versioned encoding, limits and compatibility fixtures at 12.15.1. Field names in examples below are illustrative.


**17 December extension:** [Readable Vault / local revisions](readable-vault-v1.md) defines local-owned version and unresolved-document types, historical base qualification, independent provider and whole-record hashes. A managed MD edit is not a provider revision; CSD and HTML mismatches are integrity errors. Preserve optional local data during provider recapture; default portable export stays provider-only.

## Content, placement and representation

A report, notebook or other composite artifact is an ordered set of addressable elements with typed links. Any element can itself refer to structured data. Apply the following distinctions recursively.

| Unit | Required semantics |
| --- | --- |
| Artifact and revision | Bind provider, verified namespace, kind, stable ID and revision evidence separately. Without independent identity keep a scoped local object under its parent. Never invent a provider ID from a file, title, URL, DOM position or digest. |
| Occurrence | Give each placement its own anchor, parent, role, relative order, target and revision binding, with provenance. Keep repeated placements. A card and a pane can refer to the same report. They do not by themselves prove two documents or two copies of the body. |
| Content | Preserve ordered text and typed blocks, citation positions, groups, repeated targets, tables, captions, labels, values, explanations, safe links and all admitted states, including inactive tabs. Preserve data needed to reconstruct filters and alternatives even when only one is displayed. |
| Resource or dependency | Identify the scoped target, role, required operation, known media type, size, integrity, evidence and resolution state. Distinguish original bytes, safely extracted structured data, preview and fallback. Verify external companions through Storage. A display URL cannot serve as verified bytes. |
| Representation | Record which observation and content revision a projection used, the renderer and its limitations. Layout, current filter, open tab, a screenshot, rendered HTML and Markdown cannot individually certify preserved content or behavior. |

For example, occurrence `b39` of the [GEM-A4 report](../../tests/fixtures/gem-a4/README.md) points to local object `methods`. Its revision includes three provider specifications and their data. The selected tab is view state. A text-only reader can name the object at `b39` and retain its typed link without understanding the control. A second placement gets another occurrence anchor. Print, desktop and mobile replicas count once only after establishing the same logical placement and equivalent data. Preserve disagreement as a conflict with evidence. Matching content at different positions still counts twice.

Keep an inline citation group attached to its span and ordered targets. Track occurrences, unique targets and evidence for the link independently. A bibliography, a collapsed citation button, a source mentioned several times and links inside a nested object have different cardinalities. A process panel or source catalog is a separately scoped related component when authorized and evidenced. It must not become report prose. A displayed total alone supplies no step bodies or verified destinations.

The following **logical example** uses local anchors for the report and its nested state. The links are internal to one authorized observation. Actual serialization belongs to the next versioned encoding.

```json
{
  "artifact": { "anchor": "R", "providerId": null, "providerRevision": null },
  "occurrence": { "anchor": "b39", "parent": "R", "ordinal": 39, "target": "methods" },
  "object": { "anchor": "methods", "kind": "comparison", "states": ["claude", "gemini", "grok"] },
  "view": { "selected": "claude" }
}
```

State names in this excerpt are document data. A common reader must work equally with unfamiliar state names. Map provider semantics inside registered adapters only. A missing operation requires a shared contract change and regression of existing adapters before a new adapter depends on it.

## Observation and authority

Record the requested selection, origin surface (owner workspace, shared publication, imported copy or unknown), verified access scope, viewer context when known, capture method, capture contract and observation time. Keep provider creation, publication, modification, observed revision and capture time distinct. Treat surface and authorization as independent facts. A signed-in viewer can open a share. A share can show a different presentation, subset or revision. A missing panel is an observation about one view.

1. Admit only requested, authorized, user-visible data and permitted bounded fragments through Provider Contract / Registry. An inactive tab exposed by the document controls can qualify. Hidden application state, unrelated frames, navigation, extension overlays, credentials, account or project Memory, private transport URLs and executable page code do not. Do not retain a full saved page as canonical content. Classify nested objects by their content independently of the frame used for display.
2. Scope identifiers, reference resolution, observation caches, checkpoints, receipts and coverage to the authorized origin. Treat a publication as a separate observation with its own authority. Keep any evidenced publication identity separate from the owner's artifact key. Equivalence of body text, a similar route, matching local IDs or a newer publication date cannot prove lineage, identical revision, completeness or permission to merge. A verified relation can link observations while preserving these boundaries.
3. Resolve a selected projection within its own permitted closure. Filter metadata, relations, target lists, companions, counts, warnings and fallbacks along with text. No private lookup to complete a share, even in an authenticated profile with a warm cache. Never use a share to mark an owner record current, replace it, narrow its scope, or infer deletion. Apply the same separation in reverse. Missing, revoked, stale or ambiguous access blocks the affected lookup. Preserve prior verified records under their own policy. Never create a share or switch identities to fill a gap.
4. Record evidence per component and per observation. Distinguish a component outside selection, an unchecked one, one not visible in a specific view, an unreachable target, a verified empty result and a damaged required companion. These are different outcomes. A chip, count or screenshot cannot upgrade availability or establish full coverage.

## Independent checks and updates

Report each dimension for the requested scope, including reasons for limits. Keep the existing dialogue, graph, resource and integrity claims separate.

| Dimension | Positive evidence | Failure or lower bound |
| --- | --- | --- |
| Placement | Ordered anchors and target bindings survive readback. | A known slot with an unavailable target retains its position, safe label and unresolved link. |
| Content | Admitted typed content, including non-default states, survives structural comparison. | Visible text alone leaves other states unknown. Distinguish opaque retained data from interpreted data. |
| Dependencies | Required targets resolve in scope with matching bytes or typed data and integrity. | Mark missing, corrupt or unresolved dependencies locally. Reject a false complete receipt. Preserve readable siblings. |
| Presentation and behavior | For each output, report readability separately from supported actions tested offline. | A static rendering can be readable with unsupported interaction. A working widget cannot prove completeness of its data. |

Compute a deterministic semantic comparison over the scoped content, ordered occurrences, typed edges and content-bearing dependency revisions under recorded rules. An edit confined to an inactive explanation must invalidate the affected content and its dependent report comparison, even with identical active Markdown. Keep provider revision evidence separate. Avoid recursive hashing of arbitrary hyperlinks. Compare a bounded ordered manifest of stable bindings and content digests with cycle detection. External citations are references, never requests to download a website. Layout, observation time and local availability alone do not change provider content. Compare bytes independently. Apply [revision protections](../development/csd-artifacts-and-conversation-graphs.md#comparing-revisions) before publication. Unsupported comparison or scope mismatch gives `unknown`. Do not silently replace the predecessor.

A compatible reader can skip an unknown optional type while retaining the element, original payload, ordering, references and reachable targets through an edit, replay or migration. If retention or required integrity cannot be guaranteed, refuse that write without changing the original. An unknown requirement blocks only dependent operations. Bound traversal by depth, count and bytes. Record truncation, detect cycles, reject unsafe addresses and validate required links even for types ignored by a renderer.

Use inert fallbacks at the original occurrence. Local readers may reconstruct controls from declarative data using trusted local code. Never replay provider scripts, load a live frame, issue automatic network requests or infer interaction support from an image. Restricted outputs must remain restricted even when falling back. The optional interactive reference in GEM-A4 does not change the inert HTML export policy.

## Required evidence

The [GEM-A4 acceptance matrix](../../tests/fixtures/gem-a4/README.md) extends G07. Run **GEM-A4.14** through the common registered storage boundary and **GEM-A4.15** on an independently reopened v3 test root. Both include owner/share isolation in both orders. Record source fixture checks, product results and [RES-0007B field evidence](../research/RES-0007B-gem-a4-owner-share.md) separately. No live provider is needed for deterministic tests. A dataset check alone cannot close either milestone.

### rev.12.13.3: observed publication without acquired body

An admitted `native_document` section may carry `nativeEvidence` with `providerRevision` (opaque exact source token or null), `representation` (observed_text, reconstructed_text, metadata_only), `original` (not_implemented, not_requested, unknown) and `reason` (null for text; RETRIEVAL_NOT_IMPLEMENTED, CONTENT_UNAVAILABLE or UNSUPPORTED_REVISION for a metadata-only section). No body/children is permitted for metadata_only, and this section is not an attachment/companion transfer. Missing body is never replaced with fabricated document text. Portable Markdown explicitly marks the missing body; HTML displays the evidence and JSON retains the typed section. The notice belongs to the export representation, not the source document.

Known provider ID, type and workspace establish logical identity; an exact observed revision token establishes revision identity independently of placement. Distinct observed placements of the same token retain distinct occurrence addresses. If no token is exposed, retain occurrence-derived revision evidence; do not infer equality, completeness, sequence by lexicographic order, or current viewer equivalence. Selected projection admits only selected text owners; file-only selections do not include these sections. Independent file references remain independent.

Optional `capture.nativeDocuments` records observedPlacements, represented, metadataOnly, inventoryComplete=null, originalsVerified=null. It is validated against the projected section set. Counts are placements, not unique documents or versions. Older semantic-v2 documents lacking the field remain readable. Native publication presence never proves successful exact-version original acquisition.

## Provider evidence addendum · 20 December 2026

[Research matrix](../research/RES-0010-0013-review.md) · #31, #40, #49, #51. Design requirements for the next vocabulary revision. The current wire and semantic hashes remain unchanged. Readers must preserve unknown optional payloads and refuse affected operations for unsupported required semantics.

1. **Identity and selection.** Bind a response choice to the scoped node, parent, evidence source and observation surface. Represent multiple choices and an unknown selection explicitly. Do not infer a leaf from array order or merge owner, share and alternate access surfaces by bare ID.
2. **Citations.** An occurrence binds a message/block and ordinal to one or more ordered target addresses. Passage evidence includes source revision, locator and coordinate unit when available. An unverified range remains unresolved. Keep repeated mentions even when targets are shared.
3. **Relations.** Give source groups, research candidates, imported sources, scheduled work and generated artifacts independent identities. Bind generated objects to the producing occurrence when proven. Preserve the local slot and mark a gap if a dependency fails. Keep membership separate from byte ownership.
4. **Publication.** Distinguish immutable version, mutable live resource and unknown mutability. Record selected path, graph, conversation-wide or uncertain provenance separately. Bind representations to their own bytes, type evidence, length and digest. Never silently replace a historical revision with live, rendered, converted or reconstructed content.
5. **Activity.** Preserve observed order and hierarchy of permitted visible activity, answer, file and generation segments. Unknown required blocks or unresolved applicable references block a complete claim and require a diagnostic. Positive sibling exclusion requires provenance. Keep logical identity independent of physical byte reuse.
6. **Comparison.** Check the exact target revision and selected element. A change to a retained inactive dataset changes the dependent comparison. A display-only filter does not. Missing rules give unknown. Do not recapture for a UI-only change.

## Incremental artifact acquisition

**20 December 2026 · design for Vault v3, #26, #31, #40, #49 and #51.** Preserve historical CSD JSON byte for byte. A new decoder, file transfer or resource type must not require rewriting the collection. This applies to the managed archive. A previously downloaded standalone JSON or ZIP stays a snapshot. Users can export a new snapshot that includes the additions.

### Evidence and scope

At initial capture retain the permitted stable source identity, exact source revision where exposed, origin, ordered occurrences, selected path, message and variant, provenance and safe typed fragment or an explicit gap. A type may be unknown without its occurrence being lost. Never store raw provider dumps, temporary access URLs, session data, hidden process content or Memory as a fallback. Separate dialogue coverage, reference discovery, interpretation and original-byte verification. An unknown or missing upload cannot pass the upload requirement.

| Later evidence | Required action |
| --- | --- |
| An admitted fragment is now understood | Decode locally. Bind the interpretation to the exact source and decoder version. Preserve the original fragment and its historical hash. |
| An exact resource was recorded but bytes were unavailable | Check already verified local bytes first. With authorization, resolve the resource through the adapter and verify type, size and digest. Record independent evidence for an original, preview and conversion. |
| A provider exposes a previously unseen object | Rediscover within the authorized scope as needed. Link to an earlier occurrence only with positive evidence for that exact version. Otherwise retain the new observation separately or report unresolved. |
| Only a mutable current version remains, access expired or the original disappeared | Keep the old evidence. Report the affected gap. A new capture may establish current state only. No inferred historic bytes, guessed filename match or destructive retry. |

### Publication and reading

1. Keep the existing conversation generation immutable. For an independent object use its own scoped CSD record and verified payload. A later placement can point **back to** the exact conversation identity, generation and element using a typed relation. Preserve leaf, variant and occurrence within the placement. A separate association record can join several occurrences and a shared object without changing either endpoint. Inline interpretations remain tied to their source. A real change to conversation semantics may require a new generation of that conversation only.
2. Bind provider, verified account/workspace, namespace, surface and physical root. Validate generation, element, path membership, variant, occurrence and object revision. Use stable identities and representation digests for retry. Identical bytes alone never merge logical uploads. Stage dependencies before publication, recheck authority and predecessor, commit through the Storage Port and verify on readback. An interruption must leave an independently readable base and resumable or explicitly unresolved work.
3. Derive incoming links from verified committed records. The index must be rebuildable offline and scoped to the chosen historical view. Retain exact referenced generations during compaction. Recheck branch selection and permissions before export. Exclude siblings and other scopes. Refresh only affected projections and their dependent index entries. Keep local edits and conflicts intact. Distinguish the original snapshot from the view including later additions.
4. Recompute effective coverage and dependent comparisons separately from the original dialogue digest. Unknown optional records survive an older reader or writer. Unsupported required semantics block the affected operation. Replaying the same evidence must not create another logical placement, write unchanged dialogue JSON or require another network fetch of verified bytes.

### Acceptance evidence

[Late artifact test](../../tests/rev1215-late-artifact.test.js) exercises the .72 file backend with synthetic ChatGPT and Claude conversations. The initial writer knows only conversation types. A second writer admits a dataset with a reverse link. The test checks unchanged payload and receipt bytes, identical replay, missing generation/element, foreign workspace, different namespace, restricted reader and independent historical resolution after a changed answer. It checks leaf and variant in the test itself. The generic resolver currently checks the revision and element only.

Before freezing v3, exercise missing and contradictory variants, duplicate placements, unknown types, historical pins, index loss, failed publication and restart on the browser backend. Before 0.3.1, upgrade an earlier archive, enable a previously unavailable type and test both offline decoding and authenticated targeted retrieval, including expired originals. Prove zero unrelated rewrites, idempotence, scoped rendering, independent cold reconstruction and no loss of prior or locally edited data. The file test alone establishes none of the live acquisition or automatic discovery cases.

### .75 implementation and evidence boundaries

A separate v3 root is selected in Tools with Developer mode enabled. The worker validates the extension surface, preference, provider tab and account. Current capture submits a typed manual job pinned to the verified active leaf and physical root. Normal saves and background policies stay on v2. No pruning, automatic migration or activation follows an inventory or retention review. Exact restoration needs the original receipt and verified backup bytes. Suspect bytes are preserved before replacement.

A v1 cae.storage.binary record holds base64, byte count and SHA-256 in its content. Its required cae.attachment.placement relation targets the original conversation identity, revisionId and elementId. The relation records leaf, variantId, sourceId, resourceId, providerVersion, providerFile, representation, name and MIME. The logical key includes the exact target, placement and representation for a stable acquisition. Verify prior local evidence before retry. A user_copy or observed_output also distinguishes the material digest. These are independent observations and cannot prove historical original bytes. A local copy is capped at 16 MiB, Claude reads at 8 MiB. No returned HTML is executed by the reader.

Claude D1–D4 require scoped IDs and selected placements. Match a blob only through a unique in-scope upload path, recheck declared size and MIME, and retain separate descriptions for unproven VM aliases. D5–D6 allow bounded replay of a successful output creation and paired publication, followed by ordered unique replacements on the same branch and artifact. A shell or unknown mutation invalidates replay. The opaque publication version identifies compiled_html independently of the current viewer. D7–D8 keep reference and inventory completeness distinct from byte acquisition. A verified present_files occurrence with a unique catalog path can yield observed_output. A contradictory signature, ambiguous path or changed selection cannot establish an original. Keep unknown files_v2 evidence incomplete.

For a copied root, the attachments command in tools/vault-v3-reader.js rebuilds incoming placements by reading committed binary records. It verifies payload integrity, exact revision, active path membership and variant. It reports gaps separately. No reverse pointer is written into conversation JSON. Existing standalone exports are unchanged. Live acceptance remains in QA-0042 and RES-0015.
