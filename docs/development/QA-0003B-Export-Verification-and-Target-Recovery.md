# QA-0003B — Export Verification and Target Recovery

> Historical assignment, archived from the issued instruction on 2026-12-12. Its original scope and criteria are retained; it does not authorize a new test run. Any rerun must follow [the current operator and scope rules](QA-operator-and-destructive-scope.md). The account-name component of the historical ZIP filename is redacted. For the exact-match download query, the operator supplies the actual previously verified filename privately; the placeholder is not a literal observed path.

## Context

Continue QA-0003. Do not repeat completed tests.

The operator has independently verified that the ChatGPT export succeeded:

- Filename: `ChatGPT-OPERATOR-FIXTURE-20261207-213559-167071.zip`
- ZIP size: 2055 bytes.
- ZIP integrity: PASS.
- Selected conversation: Test chat reassurance.
- Markdown contains four messages.
- Export report: prepared=1, failed=0, partial=false.

The previous "No page found" error likely resulted from CAE automatically closing its native Side Panel after accepting the export.

## TC-01 — Target recovery

Call list_pages and identify the currently available ChatGPT, Claude, CAE panel and service worker targets.

If the native Side Panel is closed, attempt to reopen it through the normal CAE interface.

Use fresh page IDs and snapshots.

Do not restart Chrome, reload CAE or repeat the ChatGPT export.

## TC-02 — Retrospective download verification

In the CAE service worker, perform a read-only search for the specific existing ChatGPT download:

```javascript
async () => {
    const rows = await chrome.downloads.search({
        filenameRegex:
            "ChatGPT-OPERATOR-FIXTURE-20261207-213559-167071\\.zip$"
    });

    return rows.map(d => ({
        id: d.id,
        filename: d.filename,
        state: d.state,
        bytesReceived: d.bytesReceived,
        totalBytes: d.totalBytes,
        fileSize: d.fileSize,
        exists: d.exists,
        error: d.error,
        startTime: d.startTime,
        endTime: d.endTime
    }));
}
```

Compare the observed result with the operator's verified ZIP.

Do not inspect unrelated download history.

## TC-03 — Claude Current conversation

Activate the existing Claude conversation "Patient test request".

Open Current in the native Side Panel.

Check whether the message selector loads the four existing messages.

Record observations at approximately 5, 15 and 30 seconds if loading persists.

Save a screenshot and accessibility snapshot if the operation remains incomplete.

Distinguish delayed loading, an explicit error and an unfinished operation. Do not classify a 30-second observation alone as an infinite hang.

## TC-04 — Claude single-chat export

Using the Chats view, select only "Patient test request".

Select Markdown and Download ZIP.

Explicitly check "Keep panel open for monitoring" before clicking Download selection ZIP.

Perform exactly one export.

Verify delivery through the relevant new Chrome download record, regardless of download state.

Allow at most 60 seconds for delivery verification. Do not retry automatically.

Record the filename, size, state and any available export report. Do not require Claude's ZIP structure to be identical to ChatGPT's.

## TC-05 — Evidence and final state

Save relevant screenshots and snapshots under C:/ChromeQA/Reports/ using the QA-0003B prefix.

Verify that the browser and CAE remain responsive.

Restore temporary UI selections where safe.

Do not change persistent settings, monitoring policies, Vault contents or provider data.

## Deliverable

Produce QA-0003B-REPORT.md and a concise result summary directly in the chat.

Distinguish operator-verified evidence from independently observed MCP results.

Follow Project Sources and the existing stop conditions. A missing individual target permits one read-only target rediscovery attempt; an actual MCP connection failure does not authorize restarting the environment.
