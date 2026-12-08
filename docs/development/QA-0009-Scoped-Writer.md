# QA-0009 — Scoped Writer, 0.2.2.30 / rev.10.3

This prompt is self-contained. No additional GitHub document access is required. Run only after the operator confirms the preparation below for THIS version. Do not infer confirmation from earlier runs.

## Operator preparation (not tester actions)

- Download the successful candidate artifact, record source commit / Actions run / artifact ID and preferably ZIP SHA-256. Extract to the dedicated QA installation directory, not the main browser profile or Web Store copy.
- Update/reload unpacked CAE and provider pages in the dedicated QA Chrome. Reopen Side Panel, then restart/reconnect Chrome Testing MCP. Confirm version 0.2.2.30 in runtime and extension listing; no independent verification claim if artifact provenance supplied only by operator.
- Confirm the authenticated QA ChatGPT and Claude workspaces and their exact physically separate Test Vault (or explicit separate roots), no active unfinished destructive/migration task, recoverable test root/backup, existing monitor settings. Enable optional writer diagnostics if desired before handoff, recording prior setting; no change of enrollment by tester. Provide the above provenance and confirmations with this prompt.

## Authorization

The tester may inspect the UI, read redacted diagnostics, create/update one new text-only disposable chat per verified QA provider titled CAE-QA-0009, export only those two chats to their confirmed Test Vault(s), and observe already-enabled monitoring. Normal UI actions for the two providers may overlap; do not inject filesystem, Chrome, network or script faults, force competing installations, change roots, fabricate claims or modify files directly. Existing normal background activity is allowed and must be distinguished from tester actions.

Destructive authority is explicit and restricted: delete ONLY those exact newly created provider chats, ONLY after recording provider/workspace/ID and verifying the saved archive receipt or operator-confirmed equivalent disk/index evidence for that fixture. After local Trash observation, purge ONLY its exact record after verifying provider/workspace/ID/path and reviewed saved evidence. If evidence is incomplete, leave the fixture intact (or retain its Trash record) and mark BLOCKED. A completed export, aggregate counter or up-to-date badge alone is not a receipt. No restore or image generation required; no deletion of existing chats/files, Purge all, claim cleanup, migration, mutating reconciliation, settings/enrollment changes, permission re-selection, automatic reload/restart or repeated failed tool action. No Memory extraction. No cookies, tokens, raw archive contents or personal IDs in report. Ask operator only for an action outside authority, or when necessary proof is missing. A failed MCP operation or Chrome/download hang must be reported, not retried or recovered automatically.

## Cases

| ID | Procedure | Expected |
| --- | --- | --- |
| TC-00 | Record runtime and MCP version, source/artifact provenance, QA profile and both scope/root confirmations. | 0.2.2.30; distinguish operator-provided and independently verified facts. |
| TC-01 | Read baseline integrity and writer receipts/claims for both scopes; monitor settings, active and queued tasks. | No newly unexplained findings; don't clear claims. |
| TC-02 | Create one disposable chat per provider; add text turn, export one and observe the other or both via supported manual/background routes. Record exact IDs, paths and saved receipt evidence. | Correct provider/root/workspace, no wrong scope or unnecessary picker. Unsupported/incomplete manual selection is separate. |
| TC-03 | If both fixtures are eligible, update them in close succession via ordinary UI; observe actual writer diagnostics and monitor progress. | Independent scopes should not wait solely for one another's workspace writer. Show timestamp overlap only if actually observed; successful sequential writes do not prove concurrency. Record local_scope workspace/compatibility if available. Never induce competing writes to same real workspace. |
| TC-04 | Switch provider and Chats/Files; verify current scope, selection, existing permissions, monitor diagnostics. | No cross-scope leak; no stale commandError after successful verified status. Naturally occurring bridge errors only; otherwise NOT TESTED. |
| TC-05 | If exact saved evidence from TC-02, delete authorized provider fixtures; observe normal lifecycle. | Exact IDs in Trash and correct evidence classification; inferred deletion is not provider-confirmed deletion. |
| TC-06 | If exact Trash identity and saved receipt verified, purge each authorized fixture individually. | Durable completion, unrelated records unchanged. No purge on ambiguous evidence. |
| TC-07 | Final integrity/transactions/claims for both providers, AFTER any purge; record actual receipt and disk evidence and monitor states. | No new unresolved transactions/claims or unexpected missing records. If reports unavailable, mark unverified, not PASS. |

Use PASS/FAIL/BLOCKED/NOT TESTED, with partial evidence described rather than invented success. Return text report if downloads or file creation unavailable. UTC timestamps. Include any remaining fixture and exact authorized operations, no raw diagnostic publication. Same-workspace exclusion, sameEntry aliases across tabs, same-named distinct roots, concurrent independent writers, root maintenance and old global-lock coexistence are native/mocked automated tests, not permission to manipulate real Test Vault. No new fingerprint/orphan recovery or ATT/STOP expectation.
