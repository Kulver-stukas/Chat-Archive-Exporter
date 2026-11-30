# Chat Archive Exporter v0.2.0 rev.7.2.2 (RC1)

Manifest: 0.2.0.12. First development candidate for replacing the v0.1.9.10 Beta line. **Not yet approved for Chrome Web Store submission.** No release tag, main-branch promotion or store update.

## Implemented

- Explicit, current-workspace-only v1 import under Tools / Import legacy Vault (v1 → v2). Review first, export a read-only JSON plan, confirm all other writers stopped, then import. No dual writing or deletion of v1 files.
- Recognize the scoped records of the 0.1.9.10 legacy global index and workspace chat ledger. Verify local original bytes and SHA-256, stream from disk through the Common Vault Writer, read back and commit. Existing valid v2 original records win. Preserve ambiguous, unindexed, mismatched and uncertain pending records in v1.
- Re-render previously indexed live-listed chat text through the shared corrected parser. No attachment or Project Source downloads in migration. Historical Markdown with verified identity and bytes can be copied if not in the live list or specifically unavailable. Existing newer v2 chat wins. Do not equate absence from the live list with provider deletion.
- Resume by accepted job/item checkpoint. Recover verified staged originals and empty interrupted new destinations belonging to the import's own transaction; nonempty unverified pending destinations require review. Keep both legacy and active data. Periodic import report in .cae/migrations/<job-id>.json; no cleanup. Import portable preferences only when absent, with both monitors disabled. Regenerate configuration and Library inventory separately via existing commands; old reports, jobs, cutoffs and permission grants are not imported.
- Chats → Download ZIP contains selected conversations in separate folders, their selected-category attachments, and export reports. No unrelated project sources, project instructions, personalization or workspace configuration. Reuse the Current attachment pipeline and verify staged member checksums.
- Current selection fingerprint permits ordinary appends when selected IDs, order and content remain identical. Changed or removed selections are refused. Existing live selector refresh is retained.
- Resolve provider URL markers in either supported order, citation groups by ordered reference IDs/positions, and sources in the newest usable model_dil_vN. Protect inline/fenced code; diagnose unresolved and ambiguous citations. Strip only exact utm_source=chatgpt.com from generated link destinations, retaining other parameters and signed URLs.
- Render explicitly identified user-visible work commentary and reasoning summaries in an Obsidian-compatible collapsed Work log callout, preserving their order; user-authored code and quotes remain distinct. Preserve file references on their actual message nodes and distinguish request context from result references; do not infer a generated Library revision from its filename or a later attachment.
- No new host/browser permissions or external services. No Memory archival. No new document formats or third-party exporter code.

## Validation in this development session

- 55 Markdown/parser assertions executed in a JavaScript harness using fetched source, with URL/UTF-8 environment substitutes.
- 34 active writer/import assertions executed in a synthetic filesystem, including 22 active v2 checks. Verified both historical and fresh chat paths, binary local reuse, cross-workspace isolation, empty interrupted-copy recovery and idempotent rerun. Test journal: 19 committed, 2 deliberately aborted, 0 unresolved or invalid.
- 12 selection/batch checks with synthetic provider/Blob/IDB/ZIP boundaries: append validation, edited/removed message refusal, two selected chats and same-name originals, independent attachment hashes, no configuration/Source request, strict offscreen output scope.
- The previous full Node run on the 7.2.2 planning baseline and UTM branch had 53 passing and 38 failing suites. The complete current native Node regression and actual Chromium upgrade/permission/lock/interruption UAT are still mandatory release gates. Synthetic fixtures do not establish physical filesystem concurrency or browser lifecycle correctness.
- The first candidate is available as an immutable GitHub source archive. A runtime-only store package can be generated with the existing packaging tool after checkout; source ZIP is not a Web Store upload.

## UAT and promotion gates

1. Stop all instances writing the chosen Vault, including v0.1.9.10. Preserve backup. Upgrade an unpacked installation over a disposable copy of Test Vault; verify manifest version and same root, permission, and workspace scope. Never mix v1 and v2 writers.
2. Pause both monitors. Tools → Import legacy Vault → Review legacy archive. Export plan; inspect exact workspace, candidates, reusable bytes, retained records and target paths. Confirm and import. Export final report, full Vault Integrity and Writer Transactions with monitors paused. Compare original v1 bytes and copied v2 checksums. No unexplained missing files.
3. Repeat import after normal finish, Stop/restart and an interrupted copy; check reports and independent journal. Test actual cross-profile same-workspace contention and disjoint-workspace writes. An abandoned claim may require explicit Tools review after all writers stop. Keep cleanup disabled.
4. Test Current with continued conversation, branch regeneration and changed selections; test Chats ZIP with one and multiple conversations including files and Cyrillic. Inspect the archive offline: no unrelated configuration or project originals. Test citation sample, multiple URLs, UTM, actual writing/work interruptions, math and file-context references.
5. Refresh Library inventory and snapshot workspace explicitly; check saved metadata, missing Source/Library recovery, ordinary/background chat exports, permission revocation/reconnection, no duplicate imports, no v1 mutations.
6. Run every native regression suite, resolve failures (do not blindly weaken historical tests), build runtime-only package and verify all entrypoints. Only then create the immutable release branch and corresponding GitHub beta release per RELEASING.md, and submit the matching store ZIP manually.

Deferred: general Maintenance, compaction, duplicate-placement reconciliation, independent Sources export/all enrollment, chat relocation lifecycle, Deleted/Trash and cleanup; Copy Markdown, verified Writing Block/Canvas version retrieval, JSON/HTML/PDF/DOCX and other providers. No automatic deletion in this candidate.
