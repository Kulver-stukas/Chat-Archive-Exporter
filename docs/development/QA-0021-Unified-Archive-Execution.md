# QA-0021 — Unified Archive Execution (0.2.2.42)

> Historical assignment extracted from [the rev.12.6 technical description](0.2.2-rev12.6-unified-archive-execution.md); original five steps retained. It does not authorize a new run or interruption. Use the current operator rules for any rerun.

## QA-0021 (authorized disposable Vault)

1. Upgrade 0.2.2.41 in an authorized profile, verify version and startup, check both providers and existing quick controls in Popup/Side Panel. Confirm no added detailed-settings screen.
2. Export Current/Selection and Chats ZIP in MD/HTML/JSON with text and available/unavailable resources. Check capture/preparation/delivery separately, exact bytes and SHA-256. Exercise Tools Manual job diagnostics on both providers; verify scope and no `root is not defined`.
3. For each provider, start a multi-chat Vault archive, including existing and new chats. Interrupt worker/browser after stage and after write before acknowledgement if controllable; resume, verify cursor and no duplicate file or recapture of staged items, compare full Vault Integrity before/after. If timing cannot be controlled, mark the specific case not tested.
4. Test cancellation, wrong workspace/root, revoked permission, no-access resources, incomplete branch/reference downgrade, newer indexed revisions and verified local-edit backup. Preserve unmatched local edits. Verify final counts exclude configuration and inventory from chat totals and distinguish resource cursor vs cumulative done. Inspect journal and candidate evidence; never remove unrelated files.
5. Record exact package/commit, profile scope, results and before/after integrity. Synthetic CI is not authenticated UAT. Keep QA-0020 residuals and full architecture gate open where not exercised.
