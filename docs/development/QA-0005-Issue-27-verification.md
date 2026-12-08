# QA-0005 — Issue #27 verification: cross-provider Vault recovery

## Mission and authority

Verify CAE v0.2.3 rev.9.4 Beta, manifest 0.2.2.26, on the dedicated Chrome QA profile with existing authorized ChatGPT and Claude workspaces and Test Vault. Record installed version, branch, candidate commit, Chrome version, and operator confirmation of the QA profile. Manifest match alone is not byte-for-byte source provenance.

The maintainer may install/update/reload CAE or restart Chrome as a deliberate setup step to reproduce Issue #27. MCP must not independently restart Chrome, change profiles, install/reload extensions, kill processes, revoke permissions, or simulate grants by writing storage. Explicit Reconnect/Repair is authorized; existing enabled jobs may naturally resume. For real permission dialogs, the operator may perform one click if MCP cannot access the modal. Record operator evidence separately. Do not create/delete provider data, modify monitoring policy, purge Vault, clear claims, or run unrelated exports. No named disposable chat fixtures required: any existing authorized non-deleted eligible chat row may be temporarily selected for navigation-only regression.

## Evidence and operating method

Baseline screenshots on 0.2.2.25 showed ChatGPT confirmation required, Claude background access needs repair with write access available, and duplicate Reselect original Vault buttons. Earlier diagnostics showed both worker/holder grants, same holder instance, idle/queue 0; not simultaneous. Do not assume that the incident is a permission revocation, missing handle or bridge error. A nonblocking foreign claim is not evidence of the cause.

Use fresh page/target discovery and accessibility snapshot after provider switches, navigation, modal or panel recreation. Confirm provider and workspace on every transition. Do not retry an inaccessible element, lost MCP transport, browser hang or stuck download repeatedly. Mark affected scenario BLOCKED and request operator action; do not confuse MCP error with CAE failure. Obtain **Tools → Access Diagnostics** for both providers before and after one reconnect, preferably Copy Access Diagnostics when downloads are unreliable; Background Monitor and Writer Claims are supplementary. Record UTC timestamps, provider/workspace aliases, Vault label, current panel/worker/offscreen permissions and sample timestamps, holderInstance, lastCode, queue/cursor, enabled state, enrollment/cutoff, actual prompt and picker events, and fixed `ui_vault_recovery`/`vault_recovery` stages. Same displayed folder name is not proof of physical identity. Do not publish raw account IDs, directory paths, tokens, signed URLs or unrelated chat content.

## Test cases

| ID | Steps | Acceptance |
|---|---|---|
| TC-00 | Confirm 0.2.2.26; record both existing workspaces, root/binding evidence and monitoring state. | Correct build and authorized test environment. Unknown physical identity stays unknown. |
| TC-01 | With both provider tabs open, operator reloads/updates CAE if needed. Before reconnect, record both popup/side panel labels and diagnostics. | Distinguish browser permission, workspace binding, provider session and background recovery. |
| TC-02 | Reconnect once in ChatGPT; confirm permission if browser asks. Do not open Claude folder picker. Observe Claude after normal switch and one refresh/monitor cycle. | Same-root already-bound verified Claude recovers if worker grant propagates; no unnecessary folder selection. Record any still-required confirmation or unverified peer. |
| TC-03 | Repeat reverse after operator-controlled reproduction, Claude-first. | Same behavior for ChatGPT, unchanged existing root and job state. |
| TC-04 | If panel has write access available but background access needs repair, click Reconnect/Repair once. Repeat in both providers if reproduced. | No picker or new permission prompt for retained granted handle. Reselect original remains a separate explicit action. If condition absent, NOT TESTED. |
| TC-05 | If already available, compare two physically different Vaults (equal names useful). Reconnect one. | No implicit rebind or recovery of different root. If second root unavailable, BLOCKED. |
| TC-06 | Observe additional previously authorized workspace or unbound workspace if available. | Only existing same-entry bindings in verified scopes can recover; no silent binding. No new account creation or login/logout. |
| TC-07 | Compare active/paused monitoring and any existing permission-blocked accepted jobs before/after. | Enabled/paused status, queue/cursor, enrollment, cutoff and unrelated cooldown/WAIT_TAB retained. Mark absent-job subtest NOT TESTED. |
| TC-08 | Close/reopen Side Panel normally; switch tabs, then one passive refresh. | No spontaneous picker or background permission prompt; UI follows verified provider. |
| TC-09 | Select two existing eligible chat rows per provider, navigate Chats → Files → Chats and across providers, then clear. | rev.9.3 regression guard; independent selection retained, no ZIP/Save to Vault required. |
| TC-10 | Record final state and diagnostics. | No unintended writes or setting changes; existing monitoring left as authorized. |

The recovery fan-out is bounded to verified open tabs (up to six peer candidates per action). If a peer is not available, record deferred and verify when it is next opened. If its browser context still needs permission, record a real browser confirmation rather than interpreting that as folder-reselection failure. Do not manufacture artificial permission states. Both recovery directions must be evidenced independently.

## Deliverable

Provide QA-0005-REPORT.md or complete Markdown in the chat if file creation is unavailable. Include exact version/commit, setup, per-case PASS / FAIL / BLOCKED / NOT TESTED, timestamps, before/after screenshots or confirmed snapshots, recovery decision stages, diagnostics, operator-vs-MCP evidence, final monitoring state, and unresolved coverage. Do not claim any unavailable file/screenshot. No automatic issue closure or release.
