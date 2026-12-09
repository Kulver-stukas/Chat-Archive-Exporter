# QA-0015 — Common Export (0.2.2.35 / rev.12)

Test the installed instance in the designated QA Chrome and Test Vault. The operator confirms the environment; record the observed version once, then execute. Do not search GitHub or establish CI provenance. Create/edit disposable fixtures and run ordinary exports freely; no unrelated data mutation, Memory, migration, reconciliation, purge or force release of locks. No need to pause healthy monitoring for downloads.

## Functional checks

| ID | Action and expected result |
| --- | --- |
| EXP-01 | In each provider, use a disposable two-turn chat containing Cyrillic, table, code, a bare HTTPS URL and both single-line and multiline display math. Export Current Markdown, JSON and HTML; Developer CSD+HTML ZIP. Record observed browser download receipt/status and actual filenames when observable. |
| EXP-02 | Export a selected question, selected answer/work log, then all messages. Change content preferences before the next export. Confirm no selection leakage and next request uses the new settings; accepted export retains its original settings. |
| EXP-03 | Chats: choose two known QA conversations per provider, download ZIP with the same format/categories. Compare ZIP member paths: Chats/title [id]/title [id].ext, optional attachments and per-chat export-report.json, root export-report.json. If the tool cannot inspect Downloads, tell the operator which files to supply; continue. |
| EXP-04 | Create or reuse a small authorized uploaded/generated attachment; export both providers. Observe failures/warnings explicitly; if accessible, confirm actual binary and relative link, JSON companion evidence and per-file receipt. Do not substitute metadata for original. |
| EXP-05 | From Chats, submit ordinary disposable fixture saves to Test Vault with Keep panel open enabled; observe completion through Monitor when needed. Test four provider/destination combinations. If panel remains open, it must retain its initiating view/selection/destination. With supported explicit auto-close enabled, verify the Vault job closes the panel and progresses; restore initial preference. |
| EXP-06 | Re-export unchanged rich fixture and check semantic hash, including the new math and link representation, where files accessible. A hash from rev.11 can differ due to corrected typed graph. |
| EXP-07 | Normal browser download observation. Separate preparation, accepted Chrome ID, complete/interrupted, and contents verified. If MCP cannot see completion, report unobservable rather than FAIL and continue. Do not repeatedly trigger a download whose result is uncertain. |
| EXP-08 | For ChatGPT only, observe ordinary durable download job and cancellation/retry if appropriate and accessible; for Claude record that direct jobs remain non-durable in this slice. Do not claim shared restart/cancel parity yet. |

The tester uses UI and available MCP, not source checkout or local CLI prerequisites. Developer inspects provided files and checks CRC, content, semantic hashes, report schema and actual transfer evidence. For a blocked operation continue independent tests. Normal writer contention is not a global blocker. Report actual attempted action, expected/observed result, evidence and PASS/FAIL/NOT RUN/UNOBSERVABLE per subcase. No repeat of full QA-0014 or release audit. Return report in chat.
