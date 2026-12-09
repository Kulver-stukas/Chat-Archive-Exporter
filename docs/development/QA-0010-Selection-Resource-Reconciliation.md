# QA-0010 — Selection and Resource Reconciliation, 0.2.2.31 / rev.10.4

## Operator preparation
Use only the successful candidate Actions artifact from the exact commit being tested. Install/reload in the dedicated QA Chrome profile and reconnect Chrome Testing MCP. Confirm the runtime version 0.2.2.31, authenticated QA ChatGPT and Claude workspace identities, exact Test Vault roots, existing monitoring settings and permission state, and backup/recoverability. Record source commit, run/artifact IDs and operator-confirmed evidence separately from tester-observed facts. Do not use the production Vault. No Memory extraction, raw credentials, raw archive contents or personal identifiers in reports.

## Authorized scope
Create/update one new text-only chat per verified QA provider, uniquely titled CAE-QA-0010. Use normal UI and existing disposable QA files or previously approved disposable chat/resource fixtures only. No deletion, purge, claim cleanup, migration, root/permission changes, enrollment changes, fault injection or filesystem writes outside normal extension operations. Do not invent unverified fixture rows; use automated fixture tests where natural reproduction is unavailable. Stop and report any MCP/Chrome/download hang without repeated retries. Do not substitute manual export or Check now for a test of automatic monitoring.

## Cases
| ID | Procedure | Expected evidence |
| --- | --- | --- |
| TC-00 | Verify version, scopes, roots, baseline diagnostics and monitor settings. | Correct candidate; no new unexplained writer/transaction findings. |
| SEL-01 | With a naturally retained stale/ineligible selection, select one verified disposable chat; inspect selection counts and export. | Button enabled for verified subset; omission explicit; only selected verified IDs accepted. Unverified intent retained. |
| SEL-02 | Repeat for resources and empty Projects where authorized; switch workspace/provider and return. | No cross-scope leakage; already saved/ineligible rows do not prevent export of other eligible selections. No unrequested export. |
| MON-02/03 | Observe a new and an updated eligible QA chat using existing automatic monitoring. Inspect revision decisions and scheduler errors/deadlines. | Distinguish observed difference, outside-scope and capture decisions. No claim that a difference is queued absent evidence. |
| MON-04/05 | After saved revision is stable, observe at least two normal eligible checks; use a manual repeat only as a separate test. | No repeated payload rewrite solely due to export timestamp or normalized title; true edit is preserved as a new revision; actual byte/receipt evidence required. |
| RES-01/02 | If a disposable Claude chat has known attachment references but unavailable originals, add a text turn and export/observe automatic capture. | Complete text remains usable; reference/inventory and original verification recorded separately; genuine incomplete branch or missing reference coverage still protected. |
| RES-03 | If an authorized disposable PartialChats fixture exists, re-read through ordinary Current/selected export. | Fresh verified observation can reconcile canonical text with known references; historical partial candidate retained; no blind promotion or deletion. |
| QA-01 | Overlap normal eligible captures of the two provider fixtures; inspect writer receipts and claim diagnostics. | Independent scoped writers do not wait solely for each other; successful sequential exports alone do not prove concurrency. |
| TC-final | Read final index/integrity/transaction/claim reports and record remaining test fixtures. | No new unresolved transaction, unexpected path or hash discrepancy. |

Report PASS / FAIL / BLOCKED / NOT TESTED per case, with UTC times, evidence and actual scope. Report unavailable evidence as such. Independent retry of missing external illustrations (RES-04) and separate performance evaluation (PERF-01) are not implemented by this candidate and must not be marked PASS. No destructive actions are authorized.
