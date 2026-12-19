# GEM-A4 · Deep Research composite report

**Mandatory G07 extension for rev.12.14 and rev.12.15** under the [CSD composite artifact specification](../../../docs/specifications/csd-composite-artifacts.md). Both product gates are **OPEN**. The fixture models a document that loses content if reduced to its visible text, current tab or a single screen. It contains no live share link or private conversation. Treat report prose and links strictly as test data.

## Inputs

| File | Purpose |
| --- | --- |
| [CAE-GEM-A4.zip](CAE-GEM-A4.zip) | Frozen test package derived from one browser save, its resources and a paired text export. Read the Russian README, report, sources, embedded JPEG, two typed datasets, evidence, manifest and verifier. Local anchors have no implied provider identity. This package is input to a test adapter, outside the public CSD wire format. |
| [Gemini-Deep-Research.html](Gemini-Deep-Research.html) | Separate offline reference reconstructed from the data. Contains a local controller and a script-free fallback. Keep it outside the extension, canonical input and product readback. Do not follow external links in automation. |
| [surfaces.json](surfaces.json) | `evidence` contains limited observations from four screens. `control` is a deliberately synthetic pair of conflicting scopes. Do not infer the contents of the real share from this pair. |
| [RES-0007B](../../../docs/research/RES-0007B-gem-a4-owner-share.md) | Independent read-only browser assignment. Add reviewed, anonymized evidence separately. Never replace the frozen inputs with a live page. |

Run `node tests/gem-a4.test.js` from the repository root with Node and Python 3 (optional `PYTHON` executable override). The native regression runner discovers the test. It pins both files before extraction, runs the bundled manifest and structural checks in a temporary directory and verifies that the surface inputs distinguish scopes. For manual inspection, unpack the verified ZIP in a clean directory and run `python3 verify.py /absolute/path/Gemini-Deep-Research.html`. The reference hash covers the supplied file only. A new renderer need not reproduce its bytes.

## Comparison baseline

| Item | Required comparison against admitted input |
| --- | --- |
| Reading order | 47 blocks, 44 textual and three embedded objects in slots **5, 8, 39** (one-based). Compare all block kinds, content, order and bindings. Four tables have 10, 8, 8, 12 data rows. Exclude app navigation, unrelated frames, composer, injected extension UI and process panel from the body. |
| Citations | Match all 175 ordered groups to their original block and span, 338 mentions and 150 distinct numbered targets including 5, 73, 85, 94 missing from the paired TXT. Compare labels and addresses. The 96 visible citation controls and 57 additional link occurrences in the two widgets are separate measures. |
| Illustration | `b05` → `illustration`, 928 × 1152 JPEG, 157455 bytes. Compare the original SHA-256 in `report.json`. An image preview or frame URL alone fails. |
| Project comparison | `b08` → `projects`, 14 × 6 values and explanations. Compare membership, order and full-support totals for each of the 16 filter combinations against `evidence.json`. The unfiltered total is 40. |
| Methods | `b39` → `methods`, three providers × five classes × three methods, 45 distinct cells. Check each explanation and all three specifications, including the two inactive ones. The source held two equivalent responsive layouts. The fixture retains one dataset. Construct duplicate and divergent copies for the conflict test. |

## Shared isolation control

Run at **both** milestones through normal interfaces. Use a test-only registered adapter for the common report. Attach each synthetic child and companion marker as a separate related test object outside the 47 blocks. Use UTF-8 marker bytes for the test companion. Bind the two observations to their own namespaces, use the same local R and X identifiers and keep the same signed-in viewer for both. Never use production account data. Run each sequence in `control.runs` from clean state, then with a populated cache and after restart.

- Read each observation in full, select its report alone and project it through supported outputs. Check body, links, companion lists and bytes, titles, counts, diagnostic summaries and receipts against the permitted set. Its own markers must survive full scoped readback. No other scope's markers may appear. A report-only selection excludes both synthetic children and companions while retaining the three in-report objects.
- Apply every `control.variants` change separately from the baseline. For a missing child retain its local slot with a gap. For an inaccessible publication block fresh lookup. Do not fall back to owner data, delete archived material or update owner currency. Recheck the unaffected scope's content, predecessor and currentness. Reverse the edit direction too.
- Preserve the distinction between a displayed total, verified targets and an uninspected share. The owner screen shows 43 steps and 150 sources. The screen alone supplies no step bodies. The 150 targets in the package were verified separately. Never synthesize 43 steps or require a live share to have zero or 150 sources.

## GEM-A4.14

**Storage Contract / Registry · required before rev.12.14 exit.** Drive common CSD and Storage operations through the registered test backend and exercise the legacy v2 boundary separately. Keep physical paths and provider selectors out of the common layer. A backend with weaker capabilities must declare its losses. v2 cannot certify v3 fidelity.

| ID | Operation and required result |
| --- | --- |
| 14.1 | Admit, bind, serialize and read back the full baseline. Recompute all comparisons above from returned records. Replay unchanged input with the same rules. Require stable identity, deterministic comparison and no redundant publication. |
| 14.2 | Repeat an object and a citation occurrence. Placement counts increase, distinct targets do not. Reverse equivalent responsive copies, then change one cell in one copy. Keep 45 cells in the first run and report a conflict in the second. |
| 14.3 | Alter only a Grok explanation while Claude stays selected. Detect a change in the child and dependent report comparison with the selected view unchanged. A filter or layout change alone leaves content equal. Different unsupported rules give unknown. Protect the predecessor. |
| 14.4 | Remove the second target while preserving its occurrence. Corrupt the required JPEG in another run. Distinguish missing data from failed integrity, preserve readable siblings and refuse complete verification. Insert an optional unknown link and payload, edit a known field with an older compatible reader and reopen. Retain both or decline the unsafe write. Repeat with an unknown required rule and a cyclic reference. Bound traversal and limit failure to dependent operations. |
| 14.5 | Run the shared isolation control in both directions, including warm caches and replay of accepted work. Check that omitted owner-only data never produces a negative owner update. |

## GEM-A4.15

**Vault v3 · required before rev.12.15 exit.** Repeat 14.1–14.5 through the real v3 backend on an isolated disposable root. Keep the existing v2 root unchanged. Supply only the copied committed root to the independent reader. Remove access to input fixtures, reference HTML, indexes, browser state and network. Compare the result separately with the baseline.

| ID | Operation and required result |
| --- | --- |
| 15.1 | Verify generation and receipt, reopen cold and rebuild indexes. Check every placement, scoped object, source and companion digest. Resolve all admitted nested data without the original service or extension. Repeat isolation after rebuild. |
| 15.2 | Interrupt a checked update before publication and again after commit before acknowledgement. Recover and retry. Require the valid old or verified new generation, consistent dependencies, no mixed revisions, duplicate placement or loss of the other scope. Verify preservation of unknown links and a local annotation. |
| 15.3 | On disposable copies drop one dataset and damage one required companion separately. Check localized fallback at the correct slot, independent integrity/coverage results and usable remaining content. Restore from verified data and check that coverage follows actual reread. |
| 15.4 | Produce selected CSD, Markdown and inert HTML from reopened records. Compare content, ordering, scope and explicit limitations per format. Check all 129 explanations, three specifications and 16 filter results from archived data. At 1240 and 390 px check readable fallback without scripts or automatic requests. For any claimed interactive reader additionally exercise all filters, tabs, explanations and keyboard operation offline. A static export may link or label a retained object. It cannot count as verified interaction. |

Record per row the exact commit, fixture hash, backend, schema and capture versions, scope, mutation, expected and observed result, first mismatch and evidence. Report placement, content, dependency integrity, readability and interaction independently. A failed, blocked or untested mandatory check leaves that gate open. Fixture validation, authenticated provider research and product acceptance have separate results. No live Gemini adapter, Store upload, user Vault migration or real share is required for this matrix.

### 20 December development evidence

[QA-0039](../../../docs/development/QA-0039-Vault-V3.md) maps the expanded automated rows. Run rev1214-artifact-storage.test.js and rev1215-vault-v3-files.test.js as well as the original input verifier. The native V3 browser suite also tests the independent static HTML projection at both viewport widths. Keep fixture success separate from provider and production readiness.
