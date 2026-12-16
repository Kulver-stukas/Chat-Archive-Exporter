# QA-0037 — Native Documents / rev.12.13.3

Target: 0.2.2.70; prior integration baseline .69. Development qualification, not Store acceptance. Existing QA-0036 Amendment 9 and residual gates unchanged. Use disposable chats and a disposable Vault; do not overwrite user archives, manipulate permission state, or force API throttling.

## Entry and acceptance

- Record manifest version, browser/profile, verified provider and workspace, active conversation/branch, output format and chosen text/files. Use operator-owned complete native-dialog interaction only if needed; STOP / BLOCKED when an external dialog is not accessible. An operator grant retained from prior runs is not new grant evidence.
- Automated: all native suites, syntax, source/store package verification and packaged startup; new targeted fixture `rev12133-native-documents.test.js`. Existing portable CSD/MD/HTML, selection, Writer and Common UI/Vault gates retained.
- Inspect CSD sections, placement links, capture.nativeDocuments, portable renderings, selected output extension and ZIP inventory (if any). Report exact observed evidence and distinguish NOT RUN, BLOCKED, unsupported retrieval by design, PASS, FAIL. No invented endpoint, downloaded bytes or complete-history claim.

| ID | Scenario | Expected |
|---|---|---|
| N01 | Inspect ChatGPT and Claude declarations; synthetic research-only native type | Type knowledge independent of adapter execution; missing acquisition stub and unknown type distinguished; no UI enabling or original request solely from type presence. |
| N02 | Claude disposable Artifact publish/edit with at least two successful opaque versions; capture only the verified selected branch | One typed logical identity, distinct observed versions and occurrence placements. Corpus matching RES-0006A modern shape is metadata_only; no guessed body/original; old inline format may provide observed/reconstructed text. |
| N03 | Repeated version, failed edit, ambiguous/missing result and divergent alternative branch | Same exact token shares logical revision, different tokens differ; each observed occurrence distinct. Failed/unpaired/duplicate/off-path records never become confirmed publications. Prior revisions retained; do not demand arbitrary history reconstruction. Synthetic negatives mandatory; live only when naturally observable. |
| N04 | ChatGPT writing block, Canvas create/edit, completed Deep Research if available | Known visible representations preserved and typed; acknowledged missing/unreconstructable body explicit metadata-only; no false original/coverage. If unavailable, NOT RUN, not inferred absence. |
| N05 | Export full and selected native-document-owning response, then select ordinary response or only an unrelated attached file | Scope preserved, excluded owners excluded, document stubs do not cause ZIP or attachment downloads; independent actual file coverage unchanged. Change token after selection => review required. |
| N06 | Portable CSD, Markdown, HTML for N02/N04; inspect offline and reopen legacy CSD | IDs/versions, presence and missing-body indication retained; no invented source text; no original claim. Older V2 remains readable. |
| N07 | Save one selected test chat in disposable Vault; compare portable download and archive semantics | Same source semantic native document representation; no cross-workspace writes, no unintended files or changes to Vault admission/pins. Ordinary files/export behavior unchanged. |
| N08 | Legacy inline Artifact / Canvas update examples and source-less stub of a future type | Safe reconstruction explicitly labeled; ambiguous edit invalidates chain rather than borrowing previous/current content. New type needs no generic parser switch. |

Exact-version original retrieval for modern Claude Artifact, full native inventory and historical version completeness are **not implemented** in .70. These are explicit continuation obligations under #40/G05, not a reason to fail N02/N06 when correct metadata-only output is observed. New live shape recognition and actual native export tests remain pending until field evidence arrives. Remaining QA-0036 tests proceed at assigned milestones.
