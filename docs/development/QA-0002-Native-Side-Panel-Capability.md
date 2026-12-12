# QA-0002 — Native Side Panel Capability Probe

> Historical assignment, archived from the issued instruction on 2026-12-12. Its original scope and criteria are retained; it does not authorize a new test run. Any rerun must follow [the current operator and scope rules](QA-operator-and-destructive-scope.md).

**Extension:** Chat Archive Exporter
**Test type:** MCP capability investigation
**Objective:** Determine whether Chrome Testing MCP can open, identify, inspect and interact with a native Chrome Side Panel.

## TC-01 — Context discovery

Identify the extension and its service worker.

Execute the following read-only function in the service worker:

```javascript
async () => {
    return await chrome.runtime.getContexts({});
}
```

Report the contextType, documentUrl, tabId and windowId for each context.

Determine whether the existing panel.html document is hosted in a TAB or SIDE_PANEL context.

## TC-02 — Opening through extension UI

If a native side panel is not already open:

1. Open the extension popup using trigger_extension_action.
2. Obtain its accessibility snapshot.
3. Click the Chats navigation button using the MCP click tool.
4. Repeat the getContexts inspection.
5. Call list_pages.

Determine whether a new SIDE_PANEL context has appeared.

Opening the side panel through the extension UI is explicitly authorized.

If a native side panel is already open, record this initial condition. Do not claim that opening has been tested.

## TC-03 — Side panel inspection

If a SIDE_PANEL context exists, determine whether it is exposed as an MCP page target.

Attempt to obtain its accessibility snapshot and screenshot.

Distinguish the native side panel from a regular tab displaying panel.html.

## TC-04 — Side panel interaction

If the native side panel is accessible, navigate between its Current, Chats and Monitor sections using visible UI controls.

Do not activate any export or configuration-changing operations.

Verify the result after each interaction.

## TC-05 — Cleanup

Restore the initial UI state where possible.

Closing a side panel created during the test is authorized. Do not close or modify pre-existing unrelated panels or tabs.

If exact restoration is impossible, report the limitation.

## Restrictions

- Do not modify extension source code.
- Do not change persistent settings.
- Do not initiate exports.
- Do not access credentials, tokens or unrelated account data.
- Do not bypass Chrome's user-gesture requirements.
- Do not substitute opening panel.html in a normal tab for opening a native side panel.

## Deliverable

Generate QA-0002-REPORT.md.

Include actual getContexts results before and after opening, MCP page IDs, tool errors and screenshots where available.

Use PASS, FAIL, BLOCKED and NOT RUN separately. Do not classify an unattempted operation as BLOCKED.
