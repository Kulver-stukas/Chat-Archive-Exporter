# RES-0006A / RES-0009A — developer review on .59

Date: 2026-12-15. Candidate 0.2.2.59 / rev.12.13. The operator has not yet run QA-0032. This is a research evidence review, not functional acceptance. No runtime changes, release, or capability promotion.

## Physical handoff independently checked

- RES-0006A.zip: 33,478 bytes, SHA-256 a988873db262f4a57797ea0210d2749a6d155281b715c3fbe5cc7e103c217d6f; CRC pass; all 26 manifest payload lengths/hashes match (27 entries including manifest).
- RES-0009A.zip: 10,861 bytes, SHA-256 75e2d47a8f8400bc3e6a4d4d186dc1c151003daa664d7e9d89253a4cda562cfd; CRC pass; all 4 manifest payload lengths/hashes match (5 entries).
- Downloads 11.zip: 75,411 bytes, SHA-256 2c5685e70298c5346eca4893483d03c61dfe299f279e7c1f406572b99fc9e86e; CRC pass, 15 entries; all six nested diagnostic CSD+HTML archives pass CRC and parse. The standalone 73-byte CSV and 245-byte viewer Markdown exactly match corresponding research payloads. Replayed both unique ordered replacements on the supplied 262-byte A1: produced byte-identical 262-byte expected A2 (SHA-256 053b7fe493b680ff8fdeba697c0d9f478a520a85bec35a79ab24280a4c341478).
- Both provider diagnostics report .59. Numeric build observed, installed-byte provenance not independently established. CI on 99be62c7 passed native regression, syntax/package and packaged MV3 (49366585195), plus Common Trash (49366585151). Earlier .57-to-.58 recovery workflow step was skipped for .59, not a .58-to-.59 upgrade test. Documentation-only head 5ee62420 also has green CI (49378953169/49378953194).
- No raw CSD, session identifiers, paths, provider responses or private diagnostics committed.

## RES-0006A — qualified claims

Three generated-resource messages have empty files/attachments, absent files_v2 and a present_files/local_resource result. This neither proves nor disproves files_v2-only uploaded-file forms. Retain conservative coverage behavior. CSV 73 bytes verified from ordinary provider Download, not a CAE original acquisition. The physical file matches the supplied research sample; Code view byte equality is reported by researcher. PDF is prior local evidence, PNG unavailable. Equal-name/size synthetic pair is not provider identity evidence. P03/P04 need actual CAE export of eligible original, including uploaded file if possible.

Physical .59 diagnostic CSDs:

| Fixture | Message count | Attachment sections | Native documents | Resource links | Owner | Representation |
|---|---:|---:|---:|---:|---|---|
| CSV | 9 | 1 | 0 | 0 | message | metadata_only, 73 expected bytes |
| Lifecycle | 18 | 1 | 0 | 1 | none / conversation_catalog | metadata_only, 248 expected bytes |
| B5 | 8 | 1 | 0 | 1 | none / conversation_catalog | metadata_only, 146 expected bytes |

All three: dialogue=true, graph=null, references=false, inventory=true, originals=null, metadata=true; resources=partial. Correct report Appendix A: relation presence is not full graph coverage; presence of reference/link is not complete references. In CSV actual section identityEvidence=source_identity, not adapter_fragment. Diagnostic CSD route is intentionally metadata-only, so lack of original bytes there is not a failure of P03. Native document omission is a real .59 representation gap: warning acknowledges native link; no versioned document section is exported.

Lifecycle: research observes same artifact object identity across three successful publish/edit/publish operations, paired tool IDs, three distinct opaque version strings and a failed edit with no structured result. Current viewer R1 associated with alternate-branch operation, current dialogue excludes that operation; exact viewer version token not bound. R1 differs materially from A1/A2 (marker, math, currency, code); size or title cannot identify revision. A2 replay proves expected reconstruction only, not independent provider v2 content. Do not treat latest viewer bytes as historical revision or current path ownership; do not sort opaque versions or synthesize branch placements.

The B5 final section, status JSON, actual CSD and cleanup supersede the outdated initial summary stating B5 unperformed. Visible authored marker paragraphs survived open/closed viewer controls. Raw request body was not inspected and no statement about absent hidden context follows. One disposable chat/artifact removed by researcher; no surviving provider fixture expected, retained CSD is offline evidence.

The .59 Claude normalizer handles a distinct known artifacts/create/update/rewrite input shape; the observed Artifact publish/edit sequence is not that shape. Plan a scoped native-document decoder under existing Object / Revision / Representation / Placement semantics, correlate successful tool result and exact version/occurrence; allow verified single-match ordered replacement only for admitted synthetic/user-visible source and label reconstruction separately. Reject missing/ambiguous result and failed edit; preserve known content and explicit gaps. No guessed retrieval endpoints or full raw source capture. Need original version retrieval or explicit unavailability, negative case for off-path publication and separate selected-path vs object-current representations. No new capability category justified.

## RES-0009A — qualified claims

| Provider | Graph paths | Source nodes on active path | Normalized active-path messages | CSD messages | Actual graph coverage |
|---|---:|---:|---:|---:|---|
| ChatGPT | 8 | 6 | 6 | 6 | null |
| Claude | 3 | 6 | 8 | 8 | null |

The .59 diagnostic counter implementation counts paths and sourceNodes/items of the ACTIVE path, not all graph nodes. Current diagnostics physically corroborate both graph counts. In latest Claude diagnostic, three-path events have inventoryComplete=null; inventoryComplete=true belongs to one-path observation. Do not infer inventory completeness of the graph from it. The two physical Claude selected CSDs (21:46:36 and 21:56:24 UTC) have identical recorded semantic SHA-256, same branch/revision, both 8 messages including 2 thinking blocks; this supports selected-path repeatability, not complete graph equivalence. ChatGPT CSD has 6 messages. All six CSDs have branchNode matching last sourceMessageId and providerUpdated matching updated; each HTML records corresponding CSD semantic digest (not independent recomputation of semantic digest). No same-state provider raw current leaf/UI capture established. Separate old /versions groups (3 and 4 snapshots) are not a single graph; no cross-product. Claude C2 missing-parent categories remain unknown. Do not reinterpret unknown parent as root.

R5 remains NOT TESTED: no actual mutation, first post-transition export or first divergent layer. Stable observations do not close QA-0031A .58 stale capture finding. P01 must retain first export immediately after actual visible change before refresh, reload or extra observations that might refresh caches. Capture available existing diagnostics without inducing extra reads; if unsupported mark gap rather than blocking. Compare same scope (provider, workspace, conversation, branch, selected messages), then re-read/refresh/reload only as needed. Research read-only original chats were deliberately left unchanged; use disposable QA fixture for transition. G01–G03/G05 partial; no change to graph-completeness interpretation.

## Disposition

Keep .59 unchanged until QA-0032. Add evidence clarifications to existing P01/P03/P04/P08, not a new full QA. Use physical research artifacts as additional baseline for .60 and later, not as substitute for QA. If QA finds actual stale capture or unsafe original binding, address before Provider Contract exit. Remaining typed snapshot/monitor/catalog boundary and native revision handling belong in the residual 12.13 work; full historical original retrieval may remain unavailable with explicit capability/coverage evidence. Preserve 12.14–17 order. No issue closures.
