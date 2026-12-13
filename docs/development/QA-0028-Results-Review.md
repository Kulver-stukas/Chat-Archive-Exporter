# QA-0028 — field evidence review · 13 December 2026

Target: CAE 0.2.2.55 / rev.12.12.3 Vault v2 Isolation, runtime commit `ea2612031c857cb89af3eb1fdf5ca58133a522e0`. Reviewed the QA conversation CSD, including the expanded report and subsequent version/continuation/download probes, two exported Markdown files and the Tools CSD/HTML ZIP. This record is sanitized; no account IDs, private paths, raw provider mappings or conversation IDs are copied.

**Disposition: MIXED; do not close 12.12.3 field qualification.** Keep the implementation baseline, but require the confirmed witness-only rewrite to be addressed by common writer admission in 12.12.4 and retested before accepting the storage milestone. No release promotion.

| Case | ChatGPT | Claude | Evidence / limits |
| --- | --- | --- | --- |
| V01 installed | PASS | PASS | Tester observed unpacked .55 and runtime manifest; package provenance not independently established. |
| V01 upgrade | NOT TESTED | NOT TESTED | No .54 before-state; no retrospective upgrade claim. |
| V02 | PASS, bounded | PASS, bounded | Tester compared actual SHA-256 with index for X/Y (898/1874 and 1862/2242 bytes respectively), and inspected prior pairs. Those four physical files and indexes are not in the supplied evidence bundle, so maintainer does not independently recompute their hashes. |
| V03 Current | FAIL | PASS | ChatGPT X rewritten 898 -> 1958 bytes, same four messages and updated index/hash; new capture_preservation_v1 and comparison. Claude X skipped with unchanged bytes/hash. |
| V03 Selected | BLOCKED | PASS | ChatGPT checkbox timed out; zero selected, no job admitted; MCP failed later. Claude X/Y skipped both. Do not infer a new export/selection defect from the blocked operation alone. |
| V04 update Y | NOT TESTED (pending) | PASS, scoped | New provider pair on both. Claude Y 2242 -> 2863 bytes, earlier three pairs retained, monitor saved 38 -> 39 and returned idle; hash matched index. ChatGPT Y still old at last inspection, running queue 42 and one conflict, no verified terminal outcome. |
| V04 first Selected write | NOT TESTED | NOT TESTED | No fresh Z. |
| V05 local ZIP | NOT TESTED | N/A | Live X was not a suitable local-only/restored fixture; actual UI routes live rows to provider. See correction below. |
| V06 monitoring | NOT TESTED (pending) | PASS, scoped | Same completed Claude Y cycle; one temporary BRIDGE_UNAVAILABLE recovered. ChatGPT final capture and attribution unverified. |
| V07 active export | PASS, scoped | N/A | Supplement and supplied artifacts establish current path fidelity for tested ChatGPT fixture; no full graph or historical export acceptance. |
| V07 historical A/B | NOT TESTED as historical export | N/A | Both alternatives visible in Versions. Opening either, closing panel and sending a continuation did not switch continuation point. Neither alternative was included in the tested active-path downloads. Direct export bound to A or B not demonstrated. |

## QA28-OBS-01: confirmed redundant publication

Field result: unchanged ChatGPT X was rewritten to add witness/comparison metadata. No lost dialogue message reported, index remained consistent. Original X bytes were not backed up in the field. P1 for storage qualification; no evidence of data loss. Root-cause reproduction below is synthetic, not proof of the exact old X header.

Maintainer ran an independent targeted test against .54 and .55 sources (same mock file-system harness and guarded V2 backend). Seed a plain 432-byte indexed Markdown projection of a synthetic complete two-message dialogue via the writer, without a coverage witness; capture the identical normalized content with positive coverage facts; use the actual inspect -> prepare(forceRefresh) -> commitPrepared path. Verify equal provider timestamp and identical Markdown body before/after. Both versions return saved, change SHA-256 and add capture_preservation_v1: .54 becomes 1131 bytes (no comparison field), .55 becomes 1499 bytes (comparison field present). This reproduces the class of defect in both versions, not a newly proved .55-only regression. No live Vault was modified by the maintainer.

Code finding: .55 prepare tries witness versions 2/1 at the indexed export time; when incoming coverage is known, neither necessarily produces a witness-free prior projection. commitPrepared only has typed comparison if a verified witness exists and can fall through to publication. The .54 implementation similarly decorates the projection when coverage facts exist. A successful content read or newly available service evidence is not itself overwrite authority.

12.12.4 acceptance additions:
- Include verified pre-witness, v1 and v2 witness predecessors with unchanged body, placement and provider revision. Exact prior projection compatibility can suppress a redundant publication, but does not certify CSD equivalence, graph or resource completeness. Preserve mtime, bytes, index payload hash and predecessor; retain newly obtained service evidence separately if needed.
- Use shared admission for Current, Selected and background, not a provider-specific UI patch. Do not simply discard YAML or compare body strings as replacement authority. Distinguish verified same projection, changed source content, same timestamp different/unknown branch, enrichment, local edit, stale and missing/corrupt bytes, and lifecycle barriers. Preserve old bytes where a newer non-prefix observation is authorized.
- Add cross-route synthetic test for pre-witness/metadata-only change, and retest field with another genuinely pre-witness indexed fixture or approved test copy; already rewritten X alone cannot reproduce this transition. Do not edit the original field Vault to manufacture evidence.
- Keep QA28-OBS-02 MCP/checkbox and OBS-03 pending queue/conflict open as observations; require terminal job evidence rather than presume a writer deadlock. OBS-04 transient Claude bridge recovery is positive only for that run.

## V05 assignment correction

In .55 `ui/state.js::chatDelivery` chooses local Markdown ZIP only for localOnly or locallyRestored and not providerVerified rows, with verified local binding and available file; ordinary live X selects provider. The existing route is not an arbitrary download-exact-Vault-file action. V05 could not be performed on the live X fixture as written. No UI regression is established; exercise the existing local-only/restored route using an already authorized eligible fixture, or test the backend exact-byte operation directly. Do not delete a conversation or revoke access to manufacture this fixture. A general explicit local-download action belongs in common UI planning if wanted.

## V07 / dialogue graph supplement

The tester viewed two historical Pair 2 versions A/B, closed Versions after selecting each, and sent two continuation probes. Both continuations appeared sequentially after Pair 1 in the ordinary transcript; neither was appended within the historical versions. This establishes a distinction between historical preview and active continuation in the tested web UI, not a universal statement that provider-side branching or graph API has been removed.

Independent artifact checks:
- Both supplied Markdown files are 1613 bytes. Unified diff: only exported timestamp and selection_scope (selected vs complete) differ; same six selected IDs, branch tip and identical body.
- ZIP 5860 bytes, CRC verified, contains conversation.csd.json (19005 bytes) and conversation.html (9511 bytes). JSON has six messages, ordered three prompt/answer pairs, five observed parent relations in a linear chain; selection IDs equal the messages and branchNode equals the final answer. Both files contain the active markers and neither contains A2/B2 alternatives. The CSD recorded semantic digest occurs in the HTML; no independent semantic digest recomputation claimed.
- CSD completeConversation=true is a selection intent; completeness fields and capture conversation/resources/metadata remain unknown, resourceCapture=metadata_only, no resource links. Do not infer absence of historical references, availability of originals or full graph from this active-path projection.

Code review: `providers/chatgpt/api.js::observeConversation` already accepts observed_graph with purpose graph, while normal current/download/archive routes intentionally request selected_path; `providers/chatgpt/normalize.js::observeConversation` and `lib/conversation-observation.js` contain graph-aware normalization/admission. Existing tests cover synthetic multi-path observations. Neither the submitted Markdown nor Tools CSD ZIP uses the full observed-graph contract; actual graph availability from the authenticated API was not probed in this QA. CSD v2 selected observation is not the full artifact graph.

Next evidence: use a bounded read-only, scope-verified graph observation on the same authorized fixture, compare the active node, the A/B alternatives visible in Versions, evidenced ancestry and coverage. Return sanitized node/edge/marker counts and admitted visible content only; never persist unfiltered mapping, hidden/private content, Memory or credentials. If absent, mark unknown/partial. Do not click Retry, edit prompts, send new messages or force provider branch switches just to test export. Preserve selected-path output as is; whole-graph persistence and independent digest belong to the existing graph contract/Storage Registry/Vault v3 roadmap, with no claim of complete graph in Vault v2. In common UI label current branch separately from whole conversation graph.

## CI and remaining gates

GitHub regression run 49155304686 and Common Trash browser run 49155304740 completed successfully for .55 (native, packaging and MV3 startup accepted by regression workflow). This does not override field V03 FAIL. Keep pending-job restart, actual upgrade before/after, clean profile without Vault, fresh Selected write, direct historical branch export, other resource/graph evidence and independent status qualification open. No runtime changes or version bump in this evidence review.
