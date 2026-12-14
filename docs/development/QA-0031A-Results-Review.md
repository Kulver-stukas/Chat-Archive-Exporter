# QA-0031A — developer review and continuation

Date: 2026-12-14. Observed field build .58 / rev.12.12.6. Scope: the QA-0031A report, its physical handoff, subsequent tester dialogue and additional Downloads archive. No raw private evidence committed.

## Independent artifact checks

- QA-0031A-handoff-.58.zip: 203,423 bytes; SHA-256 6876b6df937cd4526cbfce21ee215a44eadec092fd4a041483d3df7157106e2f. CRC pass; 88 entries, 87 listed payloads, all exact lengths and hashes match; standalone report byte-identical to embedded report. The later Claude success is not incorporated in this sealed archive.
- Downloads 10.zip: 218,938 bytes; SHA-256 908031e4bf3433e7f6eced1a2cf8ce0d9b68cfb74e2d2c7a134c66524273b613. CRC pass, 72 entries; additional Claude before/after CSD, Markdown, index and committed receipt independently checked. Retain both archives; do not silently rewrite the earlier manifest.
- ChatGPT A02: 4 -> 6 CSD messages; old IDs, parents, roles and text unchanged. Markdown 2,076 -> 2,381 bytes. Both physical Markdown and both full index hashes match the committed receipt.
- Claude A02: 6 -> 9 CSD blocks including provider-exposed thinking summaries; three user/assistant pairs. Exact earlier IDs, parents, roles and text retained. Markdown 2,350 -> 2,801 bytes; before/after Markdown and index hashes match the committed receipt (before index from handoff); prior copies match across archives. Earlier accepted append had already committed; no redundant fourth pair submitted.
- ChatGPT A03: initial B00-E again append-style, invalid for predecessor assertion; fresh same-build fixture has true non-prefix transition (4 -> 2 messages). Physical 2,086-byte predecessor is byte-identical to prior Markdown; new 1,851-byte Markdown and before/after indexes match receipt. Claude non-prefix edit already passed QA-0031. No Writer predecessor defect demonstrated.
- ChatGPT A04: four actual local ZIPs (517–520), all CRC pass; 702-byte member exactly matches retained saved Markdown; local report explicitly vault_markdown, local_restore=true, originals_included=false. ZIP's preparation-time browser_delivery=not_yet_observed is not a failed delivery; later browser status is external.

## Consolidated disposition

| Case | ChatGPT | Claude |
|---|---|---|
| B01 upgrade/settings | PASS (observed) | PASS (observed) |
| B02 Current no-op | PASS | PASS |
| B02 Selected no-op | PASS, physical evidence | PASS reported in later tester dialogue |
| B03 Current append | PASS, physical evidence | PASS, physical evidence |
| B03 two-chat Selected no-op | PASS after retry; unchanged physical Markdown/index; only metadata receipt | PASS reported after provider access restored |
| B04 non-prefix edit | PASS on fresh .58 fixture; historical .57 -> .58 E edit not exercised | PASS from QA-0031 |
| B05 local ZIP | PASS | PASS from QA-0031 |
| B06 bounded monitoring | PASS within observed scope | PASS within observed scope |
| B06 natural waiting/live restart | NOT TESTED | NOT TESTED |
| B07 reporting | PASS | PARTIAL: build/revision absent in snapshot report |
| B08 clean profile | NOT TESTED | NOT TESTED |

For Claude Selected, later dialogue reports successful one- and two-chat jobs and unchanged bytes/index, but the additional archive does not contain those complete before/after artifacts and receipts. Keep this as reported field evidence, not independent physical verification. For both providers, two-chat Selected no-op does not itself prove a changed-dialogue Selected publication. Retain outstanding field coverage without redoing passed cases.

## CI independent gate

Commit d036a24bc1014ef4f3648453ddfef2a8870dd6d5: Actions v0.2 regression run 49309716431 completed success, including all native tests, source/store package validation, packaged MV3 smoke and same-profile .57 -> .58 recovery qualification. Common Trash browser regression 49309716264 completed success. The preference comparator correction checks exact typed key/value equality regardless of serialization order. Synthetic same-profile restart/checkpoint replay is qualified; it is not evidence of a naturally accepted waiting provider scheduler job or production v3 substitution.

## Residual work and next step

- Capture freshness: the valid ChatGPT early edit initially yielded a stale CSD ZIP byte-identical to before; after ordinary provider reload two fresh exports show divergence. Diagnose provider response/branch selection/cache invalidation with a focused valid-edit before/after test. Do not assign cause to Writer without evidence.
- Reporting: consistent numeric build and revision in Claude reports; retain correct preparation vs browser delivery semantics. Do not require rewriting already delivered archives.
- B08/A07: operator disconnected existing QA Vault, provider connected and Download available, Save to Vault unavailable. This is a useful independent no-active-Vault route, not a clean-profile proof. Run the existing-profile no-Vault subcase under the original scope; keep fresh-profile subcase separate.
- Keep natural waiting-job, clean profile, remaining physical cross-version and Selected changed-publication evidence open for later qualification. No artificial live failure or rollback to generate evidence.
- Scoped .58 dialogue/recovery checkpoint is sufficient to continue development of rev.12.13 (Provider Contract / Registry completion), carrying the residual gates. Graph/storage retention remains governed by G02–G04; v2 does not certify full topology. No release acceptance, no Store submission, no runtime or version change from this review.
