# C exit and technical D review · X-88 · 29 December 2026

Review the [frozen register](retirement.csv) against both installed packages with tools/retirement.py and tools/verify_package.py. Keep the frozen inventory and compatibility fixtures available for comparison. Historical source inside the repository does not authorize runtime fallback. A successful package check covers reachable files and known routes. Field evidence is narrower than the complete operation inventory.

| Area | Available evidence | Required follow-up |
|---|---|---|
| R01, R11 · surfaces and scope | V/W projections, QA-0070 required UI cases | X01/C01 and scoped controls. Retain account-switch checks. |
| R02, R03, R12 · commands and writing | Working-only queue, typed jobs, shared access and writer. W rejected a disjoint export. X changes admission. | X01–X05, C01–C03. Verify partial delivery, recovery after interruption, no duplicate dispatch. |
| R04, R05, G04 · monitoring | Claude idle writes, S/T controls and W02 first joint Apply | X06 if available. Keep #53 retry, backfill fairness and actual post-idle publication under observation. |
| R06, R07 · inventory and settings | O through W cover selected originals, metadata-only Claude and passive services | X05/C03. Preserve identity and partial coverage limits. Never infer original bytes from extracted text. |
| R08, G03 · Tools and Trash | T local restore and W passive checks | X05/C03. Reconcile interrupted claims, cold rebuild and divergent replicas separately under #26 #47. |
| R09, R10 · prior data | QA-0070 P01 preserved the measured V profile | P01 on the same isolated W profile. No import, write or automatic conversion. |
| G01 · permissions and delivery | Edge W04 unrun after prompt. Controlled browser delivery and native permission are distinct. | X07 only on durable access. #81 needs actual idle and wake evidence. |
| G02 · shared runtime | Keep shared runtime required by v3. | Defer Readable work and qualification. |

QA-0071 P0 can settle the X-88 field scope. Before signing off C, reconcile remaining operation and recovery evidence against the original inventory. An unrun conditional test is never a pass. Do not open a second transition release for D or treat this as Store acceptance.
