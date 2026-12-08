# QA-0007 — Storage & Writer Contract

Candidate 0.2.2.28. Record manifest, exact source/artifact provenance, Chrome version, operator-confirmed dedicated QA profile and Test Vault. Existing lock/claim/monitor policy and Vault v2 unchanged. No expectation of new scoped locks, stale claim cleanup, Claude coverage or changed ATT/STOP. Do not mutate production data, inject storage, restart/reload automatically, or repeatedly click blocked MCP controls.

| Case | Procedure | Acceptance |
| --- | --- | --- |
| TC-00 | Verify candidate, both authenticated scopes, Test Vault and monitor state | correct version, distinguish operator confirmation from independently verified evidence |
| TC-01 | Inspect previously saved ChatGPT Library, revisit normally; observe an already enabled normal scan if available | previous valid inventory readable, no reset of baseline/enrollment |
| TC-02 | Read-only existing archived originals and Trash | retained local evidence, no deletion/purge |
| TC-03 | Temporary selection; switch provider/tab/Chats/Files and return | selection and Vault binding retained by scope; no unsolicited folder picker |
| TC-04 | Read-only Tools/Access Diagnostics/Activity for both scopes | no unintended mutation, typed failure evidence if naturally present, no synthetic ATT/STOP |
| TC-05 | Ordinary authorized disposable export or observed existing monitor receipt only if operator permits | existing behavior, no new forced capture |
| TC-06 | Final monitor and scope state | unchanged policy; no unrelated writes |

Exact limit/+1 and Unicode, oversized final scan, invalid staged/direct publication, preserved committed catalog and pre-lifecycle rejection are automated fixtures. Do not create 15,001 real files or corrupt a Vault for live QA. Record PASS/FAIL/BLOCKED/NOT TESTED separately, timestamps and redacted aliases. No automatic issue closure, migration or release.
