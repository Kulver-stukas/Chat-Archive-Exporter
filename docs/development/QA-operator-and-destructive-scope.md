# Common QA handoff — operator preparation and permission boundary

Applies to all subsequent authenticated CAE QA protocols. Per-test protocol may narrow, never silently broaden, these rules.

## Before sending a QA instruction (operator, not the AI tester)

1. Download the exact candidate source ZIP from the successful GitHub Actions run, record source commit/run/artifact ID and preferably SHA-256, unpack to the existing dedicated QA installation path. Confirm the target is not the production profile or published Web Store copy. Ensure no active manual/Trash/migration task or hung Chrome operation.
2. Reload the unpacked extension in the dedicated QA Chrome profile. Verify the runtime manifest and the Chrome Extensions UI version. Reload the two provider tabs if necessary to replace stale content scripts; re-open the native Side Panel. Do not start a second Chrome process against the same profile.
3. Restart/reconnect the Chrome Testing MCP server/session **after** the extension update; it may retain a stale extension listing/context. A restart is an operator action, not an automatic tester recovery. Verify list_extensions and runtime manifest again; if still different, record each source and time; do not treat a version label as proof of exact installed bytes. The stale-list explanation from QA-0007 is a hypothesis, not established MCP behavior for every build.
4. Confirm both signed-in QA workspaces (aliases only) and the intended physical Test Vault; no production accounts or archive roots. Confirm a backup/recoverable disposable test root if destructive fixtures are permitted. No existing task or competing installation may use those fixture IDs. Record existing monitoring enrollment/settings and permissions, do not silently reset them. If needed, explicitly grant the existing directory; do not select a different root.
5. Open a separate testing conversation and pass the exact build provenance, confirmation of profile/root, and the test-specific authorization below. A tester's knowledge of the version does not independently verify a Git commit or profile.

## Required authority in every tester prompt

- **Read-only:** authorize UI inspection, runtime manifest and bounded redacted diagnostics in the verified QA scopes. No token/cookie capture, raw account exports, Memory extraction, hidden storage injection or private payload logging.
- **Non-destructive writes:** explicitly say whether creating named disposable conversations/images, editing them, exporting them to the confirmed Test Vault, and observing already-enabled monitor/catalog activity is allowed. Only normal provider and CAE UI actions. No broad bulk export, enrollment changes, or arbitrary files.
- **Provider deletion:** separately authorize only exact disposable objects created and positively identified in that same test session. Do not delete existing account data, other chats, project data, or shared resources. Record stable object IDs before each delete. If an image has remaining placements/references, keep it; do not force a deletion policy.
- **Local Trash:** separately authorize move/restore/purge of exact fixture records created in this test, with verified provider/workspace, ID, path and prior saved receipt. Restore only when the specific test calls for it; local purge is permanent. Do not use Purge all, clear stale claims, repair/reconcile mutating tools, migration, manual filesystem edits, or any other destructive action unless a separate protocol explicitly authorizes it.
- If operator confirmation is missing, scope/provenance uncertain, object identity ambiguous, or an operation would exceed the allowed write set, stop that case as BLOCKED. Do not ask the user to approve each action already explicitly covered by the prompt; ask only for an additional authority outside it. Record exactly what was done.
- No autonomous Chrome/MCP restart, extension reload, provider page reload, process kill, permission re-selection, or repeated failed automation action. Request an explicit operator action with reason and resume only after confirmation. Normal configured background retries and bounded observations are not manual retries; record them.
- Report PASS/FAIL/BLOCKED/NOT TESTED per case. Separate operator confirmation, runtime/MCP evidence, UI results and disk/transaction evidence. Use UTC timestamps and redact identities. Do not publish raw logs or automatically close issues. Do not run unbounded tasks or induce a crash on the real Test Vault.

A destructive fixture is optional to a case only where the protocol says so. A block does not grant permission to use an existing chat instead.

## Self-contained handoff (QA-0009 onward)

Include all applicable permission boundaries and preparation confirmations in the actual tester prompt. A repository document is optional supporting context; inability to access it does not itself block a fully self-contained prompt. Confirm restart/reconnect and provenance for the current build, not a previous one. A destructive case requires exact saved evidence; use pre-purge and post-purge observations separately. If a diagnostic download is blocked, return the readable evidence in the conversation rather than claiming a file exists.
