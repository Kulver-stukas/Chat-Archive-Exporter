# QA-0019 — Common Durable Export Jobs (0.2.2.39)

Use the disposable Test Vault and the test accounts from QA-0018. Keep production archives outside the test. Record exact candidate version, provider/workspace, settings and job IDs. Report PASS / FAIL / BLOCKED / NOT RUN separately. Do not overwrite a user's edited file to exercise a test without explicit authorization and a verified backup.

| ID | Procedure | Expected evidence |
|---|---|---|
| DE-01 | ChatGPT and Claude Current, selected messages and selected Chats ZIP, using Markdown/HTML/CSD JSON. Close the panel after job acceptance. | Accepted ID, frozen selection, job continues, correct selected chat membership and CRC. Reopen Monitor, inspect progress and final browser receipt. |
| DE-02 | Stop/restart extension worker after CSD and resource checkpoints; reopen browser/panel. | Continue same job and scope without refetching a completed capture or duplicate delivery. |
| DE-03 | Interrupt browser delivery after preparation. Check Downloads, then explicitly retry. | Retain staged package, retry delivery without provider read, correlate browser receipt. Do not repeatedly submit uncertain jobs. |
| DE-04 | Switch workspace during accepted job; pause/cancel; return to original account. | No data read or write under another workspace. Cancel/retry only in original scope. |
| DE-05 | Both providers: inspect Chats and Files in light/dark; use verified current, intentional local edit, missing, partial, unchecked, saved file and error fixtures. | Same label/key/tone, text remains readable; no false green; filter/selection retention; local file evidence independent of server capture. |
| DE-06 | Verify selected ZIP includes text and incomplete/resource-unavailable fixtures; compare report with actual ZIP and browser receipt. | Capture counts separate from preparation and browser delivery. No unverified resource URL or invented original. |
| DE-07 | Test Manual Vault and Workspace Snapshot unchanged behavior on both providers; finish with full SHA-256 scans. | v2 Markdown and existing original/index integrity unchanged; local edit protection retained. |

Finish remaining unverified QA-0018 checks (ChatGPT mixed batch ZIP and Markdown projection, Claude prior coverage evidence as available); do not repeat established evidence merely to fill a table. Node and synthetic Chromium tests do not replace authenticated UAT.
