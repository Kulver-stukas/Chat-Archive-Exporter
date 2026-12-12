# QA-0003D — Claude Selection Stability

> Historical assignment, archived from the issued instruction on 2026-12-12. Its original scope and criteria are retained; it does not authorize a new test run. Any rerun must follow [the current operator and scope rules](QA-operator-and-destructive-scope.md).

Investigate unexpected selection loss in the Claude Chats view.

Activate Claude and open CAE Chats. Wait until the live conversation inventory has loaded.

Select only "Patient test request" and enable "Keep panel open for monitoring".

Observe selection persistence for 30 seconds without switching browser tabs or execution contexts.

Record the selected count and export button state.

If selection remains intact, obtain a fresh accessibility snapshot and immediately click Download selection ZIP once.

Do not perform service worker inspection between selecting the conversation and clicking Export.

After the export attempt, verify the relevant Chrome download record and the physical file through the C:/ChromeQA/Downloads directory listing.

If selection disappears, capture the resulting UI and report which preceding operation was performed.

Do not retry the export, change persistent settings, or modify Vault.

Return the result directly in the chat. A separate generated report file is not required.
