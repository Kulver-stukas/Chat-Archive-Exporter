# QA-0003C — Local File Access Capability Probe

> Historical assignment, archived from the issued instruction on 2026-12-12. Its original scope and criteria are retained; it does not authorize a new test run. Any rerun must follow [the current operator and scope rules](QA-operator-and-destructive-scope.md).

Use Chrome Testing MCP to determine which local file verification operations are available.

1. Identify the available MCP tools that accept local filesystem paths.
2. Open `file:///C:/ChromeQA/Reports/` in a temporary browser tab and attempt to obtain a directory listing.
3. Verify whether the five QA-0003 PNG files and the TXT snapshot are present.
4. Open `file:///C:/ChromeQA/Downloads/` and attempt to locate the previously exported ChatGPT ZIP.
5. Report its filename, size and modification time if available.
6. Independently query the corresponding Chrome download record using `chrome.downloads.search()` in the CAE service worker.
7. Determine whether any available tool can inspect ZIP contents or calculate a file checksum.
8. Close the temporary tabs.

Do not initiate new downloads, upload files to external services, modify local files, access directories outside C:/ChromeQA, or change browser security settings.

Distinguish direct filesystem access, browser-mediated file access and Chrome download metadata.

Report actual results directly in the chat. Do not speculate about untested capabilities.
