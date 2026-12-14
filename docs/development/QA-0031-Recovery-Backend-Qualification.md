# QA-0031 — Recovery & Backend Qualification

Target 0.2.2.58 / rev.12.12.6. **B00 runs on 0.2.2.57 before replacing the extension.** Use the same dedicated Chrome profile, extension installation path, provider test workspaces and Test Vault as QA-0030/0030A. Follow [operator scope](QA-operator-and-destructive-scope.md) and [fixture handoff](QA-fixture-handoff.md). No production data. Do not reinstall .56 over the current profile. No artificial crash during a live Vault write; developer CI tests controlled faults on disposable synthetic stores. Do not reset the backlog or delete claims. Ordinary reload is permitted only with no active write.

## B00 — Required physical producer handoff (.57)

Before upgrading, keep the old installation and produce `QA-0031-baseline-.57.zip` containing `fixture-manifest.json` and the actual files listed below. Each case must have its own entry per provider. Record exact installed `manifest.version` and `version_name`, extension ID, same-profile/path evidence (sanitized), selected settings and current monitor state. Commit/package SHA supplied by developer if available, never inferred. Hash and copy the actual files outside the Vault. Use unchanged QA-0030A staged ChatGPT and original Claude S03 fixture when accessible; otherwise create a new named `QA31-B00-{provider}` fixture on .57 and save its initial dialogue pairs. For B00-A, preserve the actual initial count N and add one new unique pair on the consumer; N need not be one. For B00-E retain a separate fixture with at least two pairs for a real early-prompt edit. Do not claim retroactive .56 provenance.

| Fixture ID (both providers) | Produce on .57 | Consumer invariant |
|---|---|---|
| B00-U | Unchanged witnessed dialogue; physical Markdown, CSD, exact index row, latest committed receipt, provider marker/revision, exported ZIP | B02 byte-identical no-op; fresh provider ZIP compare content, not full file bytes |
| B00-A | First revision of a named append fixture; same artifacts; retain live chat | B03 append one new pair; all N+1 pairs once; exact index/readback |
| B00-E | First revision of an edit fixture; same artifacts; retain live chat | B04 non-prefix edit preserves exact predecessor |
| B00-L | Existing protected local restore absent from provider, physical restored Markdown, index row and restore receipt; if none, operator-approved disposable restore only | B05 local ZIP exactly matches saved bytes even with Vault/HTML selected |
| B00-P | Settings and extension identity, queue and job/receipt snapshot; if an already accepted disposable job is legitimately waiting, its ID and evidence | B01/B06 same profile, retained settings, no duplicate jobs |

For every file include path, bytes, full SHA-256 and role in manifest. Deliver the actual ZIP to operator; do not just describe where files exist. The developer can inspect uploaded ZIP without contacting the live provider. If producer step is impossible, say so; proceed with independent functional cases but do not claim cross-version qualification. Do not change old fixture content before its corresponding consumer step.

## Consumer on .58

| ID | Case / expected evidence |
|---|---|
| B01 | In-place upgrade with same extension path and profile, no active writer. Confirm extension ID, manifest build/revision, permissions and settings retained. If the operator must install/reload, request only that action. Compare B00-P. If no naturally pending job, live pending-upgrade case remains NOT TESTED (synthetic CI separate). |
| B02 | Current and Selected on B00-U, both providers. Exact prior Markdown/index hash, no new dialogue transaction; metadata report transaction may occur. Report `VERIFIED_CURRENT` or actual explicit reason. Compare original Claude S03 append fixture if accessible; QA-0030A A03 used S04, not that fixture. |
| B03 | Add one uniquely marked pair to the actual N-pair B00-A baseline; verify prefix preservation and N+1 pairs, committed receipt and physical readback. Exercise Current and a two-chat Selected job; use separate revisions/fixtures if needed. Repeat unchanged. |
| B04 | Actually edit an existing early prompt on B00-E via provider UI (not send an additional prompt); verify non-prefix CSD transition, new revision and exact predecessor under `_Snapshots/PreservedCoverage`, index and receipt. Preserve both physical files. |
| B05 | With Vault selected and HTML or JSON format selected, click `Download saved Markdown ZIP` on B00-L. No ordinary checkbox required, no provider body read, no Vault write, no new Trash/Restore. ZIP member hash equals saved Markdown; report `source:vault_markdown`, `originals_included:false`. Selection and format unchanged. Repeat in Download/Markdown. Existing provider dialogue ZIP separately tests live capture route. A verified protected local restore is sufficient to exercise local ZIP; provider absence is a separate lifecycle assertion and must not be inferred. If missing/modified indexed file exists, verify no eligible export and no unsafe fallback; never deliberately corrupt live Vault. |
| B06 | Observe ChatGPT/Claude monitor before and after bounded scan; record queue counts, actual job IDs and receipts, explicit blocked reasons. Verify natural waiting job progresses after writer release without resubmit. Existing conflict left intact. No artificial interruption in real Vault. |
| B07 | Confirm `dialogue current` means verified selected dialogue, not full graph/resource coverage; unknown coverage and local restore remain explicit. Confirm numeric build and revision separately in provider-appropriate reports (ChatGPT `_archive_report.md`; Claude snapshot/job report). Do not require the other provider's filename; record missing provenance fields separately. Compare job, receipt and actual bytes. |
| B08 | Separate clean test profile without Vault: provider Current and Selected ZIP must not request Vault access or write it; local ZIP unavailable. Report separately if operator cannot provide profile. |

## Required outgoing handoff (.58)

Create `QA-0031-handoff-.58.zip` with physical `.58` copies and manifest for B02 unchanged, B03 append (both revisions), B04 predecessor/new revision, B05 restored/ZIP and B01 settings/provenance; per-provider CSD, Markdown, index rows, receipts and ZIP as applicable. Preserve source fixture IDs for the next graph/storage contract revision; future developer specifies the consumer version. Include a separate results matrix with PASS/FAIL/BLOCKED/NOT TESTED and reason per provider/case. No raw private traces or unrelated files. Local/field qualification and CI backend substitution/controlled faults are independent gates. No Chrome Web Store release authorization.

## Follow-up

QA-0031 executed with partial qualification. See [developer review](QA-0031-Results-Review.md) and [QA-0031A](QA-0031A-Targeted-Recovery-Retest.md). Apply the adaptive retry policy; no rollback to .57 to manufacture missing historical artifacts.
