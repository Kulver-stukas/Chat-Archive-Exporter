# CSD · Composite artifacts and scoped observations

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
