# QA-0003 — CAE Two-provider Functional Smoke Test

> Historical assignment, archived from the issued instruction on 2026-12-12. Its original scope and criteria are retained; it does not authorize a new test run. Any rerun must follow [the current operator and scope rules](QA-operator-and-destructive-scope.md).

## Objective

Perform the first functional user acceptance test of Chat Archive Exporter using the Chrome Testing MCP plugin.

Execute actual tests. Do not merely describe how they could be performed.

Consult the four Project Sources for product behavior, functional expectations, execution rules and candidate-specific limitations.

## Test environment

- Product: Chat Archive Exporter (CAE).
- Manifest version: 0.2.2.23.
- Build label: 0.2.3 rev.9.1 (Beta — Capability Contract).
- Dedicated Chrome Testing browser.
- Authenticated ChatGPT and Claude test accounts.
- Existing connected Test Vault.
- Native Chrome Side Panel already opened by the operator.
- Existing chrome://extensions tab.
- Competing browser sessions have been closed by the operator.

Extension installation, source-code updates and reloads remain the operator's responsibility.

## TC-01 — Environment preflight

References: ENV-01, ENV-03.

Identify the available browser targets, extension ID, manifest version and build label.

Verify the provider context and displayed Vault connection status for both providers.

Record existing monitoring activity, pending jobs, warnings and unresolved conflicts.

Do not assume that restarting Chrome resolved historical errors.

## TC-02 — Side Panel navigation

Reference: ENV-02.

Using the existing native Side Panel, inspect:

- Current
- Chats
- Files
- Configuration
- Monitor

Verify that navigation works and the corresponding controls and information are displayed.

Do not initiate inventory refreshes, configuration capture or bulk exports.

If a view automatically initiates an operation, record that behavior.

## TC-03 — Provider context switching

References: ISO-01, CAP-05 (UI-level verification only).

Switch sequentially between the existing ChatGPT, Claude and chrome://extensions tabs, then return to ChatGPT.

Verify the provider indicator, workspace context, Vault status, conversation inventory and monitoring status after each transition.

Check whether information from the previous provider remains incorrectly displayed or actionable.

Distinguish harmless retained labels from incorrect verified context.

Do not modify provider account settings.

## TC-04 — Current conversation

Reference: CUR-01.

Inspect the following existing test conversations:

- ChatGPT: "Test chat reassurance".
- Claude: "Patient test request".

Verify that the Current view corresponds to the actual conversation, including its title, message count and available message selections.

Compare a small amount of non-sensitive visible conversation content with the extension preview, where available.

Do not send new messages or regenerate responses.

## TC-05 — Monitoring diagnostics

Inspect the Monitor view and in-page Widget for both providers.

Compare:

- Monitoring enabled/disabled state.
- Current operational status.
- Indexed conversation count.
- Pending tasks.
- Vault access.
- Historical and active conflicts.
- Library/catalog monitoring status.

Investigate visible inconsistencies using available read-only diagnostics.

Distinguish expected provider limitations from potential defects.

Do not change monitoring settings, clear claims, force retries or initiate maintenance.

## TC-06 — ChatGPT single-conversation export

This is a limited text-only ZIP delivery test, not a full attachment-export test.

Before proceeding, verify that there is no unresolved writer warning, active manual export or unfinished browser download. If active background writes prevent a safe test, mark this case BLOCKED.

Using the normal CAE interface, export only "Test chat reassurance" as a ZIP download.

Do not select Vault as the output destination.

Record separately:

1. Whether CAE accepts the export.
2. The displayed export result.
3. Whether Chrome completes the download.
4. The resulting filename and file size, if available.
5. Whether the ZIP contents can actually be verified.

If permitted by the available MCP tools, use chrome.downloads.search() in the CAE service worker to inspect only the relevant download record.

Do not report unrelated download history.

## TC-07 — Claude single-conversation export

Repeat TC-06 for "Patient test request" only after the preceding download has demonstrably completed.

Compare the two providers' export procedures and observed results.

Do not assume identical implementation or delivery semantics.

## TC-08 — Final environment verification

Verify that the three original browser tabs remain available, CAE responds to UI interactions and no test download remains unfinished.

Record the final monitoring and Vault status.

Restore temporary UI selections where safe. Leave the existing Side Panel open.

## Evidence

Save screenshots of relevant CAE UI states under:

`C:/ChromeQA/Reports/`

Use the take_screenshot filePath parameter if available.

Example filenames:

- QA-0003-TC03-ChatGPT.png
- QA-0003-TC03-Claude.png
- QA-0003-TC05-Monitor.png
- QA-0003-TC06-Export.png

Save additional screenshots only when they document a specific defect or important result.

Report actual local paths returned by the tools. Do not claim screenshots have been attached to the conversation unless they actually have been.

Collect relevant CAE console errors and sanitized network error summaries where necessary.

## Restrictions and stop conditions

- Execute tool calls sequentially.
- Do not install, reload, disable or uninstall extensions.
- Do not modify extension source code.
- Do not change persistent settings.
- Do not write manually to Vault.
- Do not create or delete provider content.
- Do not access credentials, cookies, tokens, Memory or unrelated personal data.
- Do not bypass the normal CAE user interface.
- Do not start overlapping downloads.
- Stop immediately on browser unresponsiveness, MCP disconnect, persistent writer claim or unexpected account/Vault change.
- Allow at most 60 seconds for each small test download. If completion cannot be confirmed, stop the download tests and report the last observed state.
- Do not automatically retry a failed export or restart Chrome.

## Deliverable

Produce QA-0003-REPORT.md according to the Project Sources reporting protocol.

For each test case provide expected behavior, actual observations, evidence and PASS / FAIL / BLOCKED / NOT RUN / N/A status.

Separate CAE defects, MCP limitations, provider limitations and unverified hypotheses.

If local ZIP contents cannot be inspected through authorized tools, specify the exact files requiring human verification. Do not mark end-to-end export verification as PASS without sufficient evidence.

Also provide the result summary directly in the chat so that obtaining the report does not depend entirely on Chrome Downloads.
