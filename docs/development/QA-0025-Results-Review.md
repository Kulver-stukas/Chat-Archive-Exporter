# QA-0025 — Independent results review

Date: 2026-12-12. Tested runtime label: 0.2.2.47 (rev.12.10); exact installed commit and package hash were not checked, per operator instruction. This review is a sanitized summary of the operator-supplied report, Writer exports, integrity diagnostics, artifact fixture and earlier QA-0023/0024A evidence. It is not release acceptance. Raw evidence remains with the operator.

| Test | Review verdict | Evidence / limit |
|---|---|---|
| TL-01 / WE-02 | PASS (observed routes) | Three unchanged saves each: zero chat writes, candidates or preserved revisions. ChatGPT: six metadata and three activity receipts. Claude: three snapshot reports. |
| TL-02 | PASS Claude background; other routes open | Canonical 1,679 → 2,419 → 2,612 → 4,149 bytes, final hash verified by Integrity. Three background chat commits appear in the supplied receipts; do not reduce these to the one later selected operation. |
| TL-03/04 | NOT TESTED as specified | A background preservation receipt for the exact prior 1,679-byte revision precedes the 2,419-byte commit. This is positive evidence of preservation ordering, not a byte-level sibling/replacement qualification. Require the physical indexed backup and actual changed-branch scenario in QA-0025A. |
| TL-05 / WE-05 | Known findings, no new integrity regression established | ChatGPT 49 verified indexed files, Claude 109. No missing files; Claude 1,112 vs 1,181 bytes is the known 69-byte QA-0021 local edit. Three unindexed backup chat files and corresponding duplicate IDs are historical QA-0024 backup fixtures. Preserve these observations; do not silently repair or erase them. Journal recovery and complete historical coverage are not qualified. |
| RC-01 | PASS observed text-current/resource-incomplete distinction; PARTIAL matrix | Unknown/false dialogue coverage and remaining precedence cases still require targeted checks. |
| RC-02/03 | NOT TESTED / PARTIAL | No controlled coverage downgrade; inventory remains partial. Do not equate reference, inventory and original evidence. |
| AF-01/02 | BLOCKED for live fidelity | Provider Markdown contains A TOKEN B; CAE export reports CATALOG_ONLY_UNVERIFIED, no native content. Literal substitutions not executed. RES-0006 observed a different Artifact tool shape; keep #40 open and continue RES-0006A. |
| WE-01 | PASS one existing-queue window | 30:48 observation, 579 loose committed receipts unchanged; latest detailed subset matched in the two exports. Last sync.json commit reduced 658 to 410 bytes; no new observed sync-control commits in the window. Prior QA-0024A had 28 in 30:48. Queue 30 → 26 → 23 → 28 across observations; new work/retry reasons not established. Not a complete historical-journal scan or a drained-queue qualification. |
| WE-03/04 | NOT TESTED | Actual durable setting change and operator restart required. |
| UX-01 | PASS for measured 96 CSS viewport cells; PARTIAL broader matrix | Installed side panel; enabled action hit-test when applicable, disabled Claude Files without eligible originals. Expanded filters/long titles, full keyboard path, actual browser zoom 125/150 and Edge remain open. |
| UX-04 | PASS observed transitions | Both providers, including late refresh; no stale Files status observed. |
| UX-REG | NOT TESTED in full | Targeted Current/Chats/Files/Monitor and selection/destination checks remain. |
| CI | Previous FAIL; correction in this commit | At 51eb60ace: 188/189 native suites, only vault-v2-hotfix.test.js:158 counter change persisted. This expectation contradicts the portable-intent policy; new test asserts no volatile rewrite and positive durable changes. Runtime and manifest unchanged. Subsequent CI passed at e95d1b1c (run 49013712818: 189/189, package and MV3 startup passed). CI/provenance is a developer release record and does not gate functional testing. |

## Disposition

Do not repeat passing cases wholesale. [QA-0025A](QA-0025A-Targeted-Rev1210-Acceptance.md) is a separate targeted continuation, with branch safeguards, queue progress, drained interval, real settings/restart, coverage and remaining UI checks. Acceptance of rev.12.10 remains open; #40 may be carried forward as an explicit known capability limitation, not a fidelity PASS. Recovery/scale/compaction architecture remains rev.12.11; durable jobs and report cost remain rev.12.12. No issue closure is implied.
