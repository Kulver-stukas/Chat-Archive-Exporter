# QA-0031 — developer review of .57 → .58 field evidence

Date: 2026-12-14. Candidate .58 remains partially qualified; no Store/release acceptance.

## Artifact verification

Independently checked the uploaded final baseline and handoff ZIPs: CRC passes, all declared file lengths and SHA-256 match (45/45 and 68/68). Baseline 57,503 bytes, SHA-256 8c3f11f3f182090fb89b3e388484f3d2738ffac46e264cb9d95bec08b8b1421a; handoff 87,708 bytes, SHA-256 33120e4b9edf97754cef7ec5ddab1a1e3de959b0097ec95afae7ed35e4e4accf. Final baseline is authoritative; earlier backup not used. Baseline manifest missing_artifacts is empty despite matrix gaps; handoff lists 12 missing artifacts. Integrity does not imply completeness. Do not publish raw evidence.

| Case | ChatGPT | Claude | Developer disposition |
|---|---|---|---|
| B01 | PASS (observed identity/settings) | PASS | Pending-upgrade subcase not tested. |
| B02 Current | PASS bytes/index/original receipt | PASS | ChatGPT explicit skip code not retained; diagnostic gap only. |
| B02 Selected | BLOCKED | BLOCKED | Inventory/checkbox timeout; retry safely. |
| B03 | PARTIAL | NOT TESTED | Existing A baselines have two pairs; use N+1 with unique marker. B04 ChatGPT incident is append evidence, not full B03 (repeated marker, no Selected). |
| B04 | INVALID SCENARIO / RETEST | PASS | ChatGPT old four CSD message IDs, parent links and text remain; new user message is child of old final answer. Two pairs became three, not a non-prefix edit. No predecessor snapshot required for this append; alleged defect not established. Claude active branch changed from two pairs to one; physical 2,263-byte preserved snapshot exactly equals prior Markdown. |
| B05 | BLOCKED / RETEST | PASS exact local bytes | Two Claude ZIPs (Vault/HTML and Download/Markdown) match 1,284-byte restored Markdown exactly; reports identify vault_markdown and no originals. ChatGPT click timed out; no confirmed download and no retry. Provider absence remains separate/unverified. |
| B06 | PASS bounded monitoring | PASS bounded monitoring | Natural committed ChatGPT background update observed; waiting phase not witnessed; pending-job recovery not proven by this transaction. |
| B07 | PASS | PARTIAL | ChatGPT report shows numeric build and revision. Claude snapshot report lacks these fields; do not require ChatGPT-specific filename. |
| B08 | NOT TESTED | NOT TESTED | No clean profile supplied. |

No Writer runtime change is justified by B04 as executed. Test-only QA correction: use [adaptive operator scope](QA-operator-and-destructive-scope.md), N+1 append, verify actual branch divergence before evaluating predecessor preservation, permit safe retries. Follow [QA-0031A](QA-0031A-Targeted-Recovery-Retest.md). Preserve original QA-0031 results and attempts.

## CI independent gate

Original .58 run 49271196056: native regression, package validation and both packaged MV3 smoke tests passed. Same-profile upgrade test failed after .57 stage with "Preferences changed" before replay. Both builds' preference read/write code is unchanged; raw JSON hash comparison of flat preference objects may be sensitive to property ordering through Chrome storage. Verify semantic key/value equality including _revision; do not weaken actual preference preservation or checkpoint checks. Until rerun completes, upgrade replay remains unqualified. Common Trash browser regression passed (49271196127).
