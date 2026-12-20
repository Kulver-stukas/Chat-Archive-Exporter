# QA-0039 · 0.2.2.72 / rev.12.15 development build

20 December 2026. Base 6d42239. Identify each run by the Actions head SHA, manifest and artifact ID. Use the integration branch v0.2 regression artifact `v0.2.2.72-test`. This is an isolated development build. Do not promote to production or enable a second writer against a user Vault. The existing V2 runtime remains authoritative. No automatic migration, cleanup, user-facing V3 switch or additional provider permissions.

## Reproducible checks

Run from a clean checkout with Node 24 and Python 3. The standard regression discovers every native *.test.js suite. The separate browser job runs tests/rev1215-v3-fsa-browser.py using Chromium and Playwright. Check both jobs and the packaged MV3 worker and panel smoke log. The runtime-only ZIP excludes the Node utilities and fixture inputs. The checkout contains them.

| Case | Procedure and expected evidence |
| --- | --- |
| S01 | rev1215-controller, sync-controller, background-monitor and Library lifecycle. Interleave two wakes, pause between scopes, inject a failure. Require no overlap and rearming. Stop with matched, mismatched, absent and inaccessible Library payloads. Only matching bytes advance. No provider requests during settlement. |
| S02 | rev1215-peer-review and generation-inventory. Pin an accepted pre-stage job on a second declared participant. Require retained lineage, all receipts and zero deletion authority. Omit, change or replay an offer across runs. Require refusal. Check both local base and projection selectors and historical physical corruption. |
| S03 | Set CAE_GENERATION_SCALE=38000 for tests/rev1215-generation-inventory.test.js outside CI. Local trial verified 38,000 synthetic CSD records, 45,942,000 bytes, 149 pages and exclusion of 13 shares. Separately run node tests/rev1215-disk-scale.js for 38,000 real filesystem head reads, excluded share and byte drift. No inference about sync clients or throughput. |
| S04 | rev1215-copy. Interrupt chunk publication, retry and compare the V2 directory hashes. Check wrong root, traversal, local drift and changed gzip data. Interrupt copy compaction and restoration separately. Only a completed manifest with the matching external proof permits restoration. Compare every receipt and generation byte digest. |
| S05 | rev1215-v3-fsa and native OPFS. Reopen handles, rebuild current and generation indexes, inspect peer responses, interrupt stage and acknowledgement, and preserve the previous generation and local edits. Check both registered providers. Two roster entries in a fixture do not constitute two independent physical installations. |
| S06 | Compare Chat and Library effective state in the four combinations and with unavailable evidence. Confirm no draft is presented as saved. Existing QA-0038 C19/C20 checks remain applicable. Check pause, lost permission and worker restart in a disposable profile. |

## Composite fixture

Frozen CAE-GEM-A4.zip SHA-256 f7c6483ab8e0c7bdb90213ef5fabfd09262fbbddd0354c88812591ef29e22f9a. Test vocabulary v1, cae.csd-artifact.v1 and cae.vault.v3.generation.v1. Use both observation orders and an independent process given the copied root. No live Gemini calls. Capture the first failing assertion and named suite log in the workflow report.

| Row | Checks |
| --- | --- |
| 14.1–5 / 15.1 | Scoped CSD round trip, repeated no-op, independent inventory from receipts, full child and companion bytes, 47 blocks, 175 groups, 338 mentions, 150 sources, 10/8/8/12 table rows, slots 5/8/39. Equal responsive copies collapse. Divergence blocks admission. Check child loss, inaccessible publication, clock and child changes in both directions. |
| 15.2 | Interrupt after payload and after receipt. Require old or new exact read, retry without duplicate, unknown optional link, local annotation and retained predecessor. Refuse an older writer that would drop the unknown link. Mutate an inactive explanation, repeat a reference and citation. |
| 15.3 | Remove methods and damage JPEG bytes on disposable copies. Verify localized fallback at b39 and b05, sibling readability, exact repair and restored readback. This backend reports a missing body with an existing receipt as corruption. An absent target with no receipt is missing. |
| 15.4 | Run the cold reader with json, markdown and html. Validate selected CSD and four dependencies without synthetic external markers. Compare 129 explanations, three specifications, 16 filter results and the JPEG digest. The HTML test disables JavaScript and networking at 390 and 1240 px. Static text fallback only. No interactive renderer claim. |

## Copy utilities

Use existing empty, disjoint output directories and a stopped, disposable source. Keep the exact source for recovery. The tools operate outside the extension.

```sh
node tools/vault-copy.js migrate V2_COPY EMPTY_V3 PROVIDER WORKSPACE
node tools/vault-copy.js pack V3_COPY EMPTY_PACK
node tools/vault-copy.js restore PACK EMPTY_RESTORE PROOF
```

The migration reads registered workspace manifests and chats, sources and metadata indexes. It checks path, ownership, length and SHA-256, reuses 1 MiB binary chunks and publishes a scoped receipt list last. Restart with identical inputs. This is indexed file preservation, including Markdown bytes, with unknown dialogue coverage. It does not reconstruct a provider graph, migrate outstanding jobs, adopt partial files, or activate the result. A changed source or unsupported layout requires review. Limits include 16 MiB controls, 128 MiB per file, 50,000 record directories including chunks and bounded CSD sizes. Use new destinations for different inputs.

Pack retains the root marker, receipts and canonical payloads. It omits derived caches, staging and live controller state. Preserve the returned proof outside the pack. A partial restore is unfit for use. Resume on the same target with the original proof. This is reversible compression of a quiescent copy. There is no in-place user generation retirement or claim of power-loss durability.

## Further qualification

Keep #26 open. Test physical independent browsers and a delayed sync client under an explicit installation roster, safe relocation, consent and downgrade, interrupted migration and rollback after new writes. Do not infer complete peer coverage from timeout or a local registry. Provider-side inventory continuation and large authenticated sessions need separate trials. Keep product qualification separate from the offline G07 matrix. No live Gemini session is required for the fixture. Research work is tracked in #51 and #40.

## Evidence received 2026-12-20

Operator report for .72 records PASS on S01–S06. The 38,000-item scale run and disposable copy checks passed. Unclean ChatGPT and Claude copies stopped with 7 and 27 blockers. On prepared disposable copies 91 and 182 indexed records restored 397 and 757 files byte-for-byte respectively. No production V3 activation. Live pause retained queued work without pausing Library or Claude. Windows native sweep ran 221/227 successfully. Six platform-dependent test failures are tracked in QA-0040 S07. Configuration and monitoring UX findings are tracked separately from migration acceptance.
