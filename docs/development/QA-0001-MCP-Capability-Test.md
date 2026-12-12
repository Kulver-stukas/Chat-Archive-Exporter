# QA-0001 — Chat Archive Exporter MCP Capability Test

> Historical assignment, archived from the issued instruction on 2026-12-12. Its original scope and criteria are retained; it does not authorize a new test run. Any rerun must follow [the current operator and scope rules](QA-operator-and-destructive-scope.md).

**Extension:** Chat Archive Exporter
**Expected version:** 0.2.2.23
**Test type:** Smoke test
**Objective:** Establish which extension testing operations can actually be performed through Chrome Testing MCP.

## Test cases

### TC-01 — Extension discovery
Call list_extensions. Verify the extension name, ID, version and enabled status.

### TC-02 — Popup access
Use trigger_extension_action to open the extension popup. Obtain a screenshot and an accessibility snapshot if available.

### TC-03 — Interface inspection
Identify the visible controls, tabs, buttons, status indicators and error messages. Do not activate export operations.

### TC-04 — Service worker
Identify the extension's service worker. Determine whether its execution context and console messages are accessible. Do not inspect authentication secrets.

### TC-05 — Side panel
Determine whether the extension side panel can be opened and inspected using the available MCP tools.

### TC-06 — Console diagnostics
Collect relevant extension errors and warnings. Distinguish extension errors from unrelated browser messages.

### TC-07 — Cleanup
Close only temporary pages or panels opened during this test. Verify the final browser state.

## Restrictions

Do not export chats, modify extension settings, reload the extension or execute state-changing JavaScript. Opening and closing test UI components is permitted.

## Deliverable

Produce QA-0001-REPORT.md according to the QA Executor Instructions. Include actual tool results, limitations and any deviations from the test procedure.
