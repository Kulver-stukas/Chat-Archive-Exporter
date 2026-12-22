# Common QA handoff — practical testing and scope

Revised 2026-12-22 (#58: scoped permission preflight and native-dialog recovery); includes the 2026-12-14 QA-0031 revision; includes the 2026-12-12 correction after QA-0025A blocked starts. This rule supersedes contradictory preflight, provenance and repeated-confirmation requirements in earlier QA assignments and related documents, including when those assignments are resumed. Historical release records remain unchanged.

## 1. Start testing

- The maintainer's handoff of a QA task authorizes the ordinary non-destructive actions described in it within the established test environment. Reuse an already confirmed test profile, workspaces, Vault and MCP connections. Do not demand a new confirmation or repeat an already successful preflight.
- The tester records the installed extension version and observed environment using available tools. If version/scope is visibly wrong or a tool actually fails, report the specific problem and continue independent cases where possible.
- Commit SHA, Actions run/artifact ID, package hash and exact installed-byte provenance belong to the developer's build/release record. Record them if already supplied or independently available; otherwise say "not verified". Missing provenance, GitHub access, or CI metadata **never blocks functional QA**, including authorized fixture creation and exports. The developer, not the tester, reconciles build identity and CI before final release approval.
- A maintainer's confirmation that the requested version is installed is sufficient to start QA. Test results are attributed to the observed runtime version, not an unverified commit. CI failure or unknown CI is a release qualification issue, not a reason to refuse to collect field evidence.

## 2. Scope and autonomy

- Within the designated test accounts and Test Vault, routine UI inspection, diagnostics, reading test files/indices/receipts, creating and editing named test fixtures, saving/exporting those fixtures, and observing current monitoring are authorized by the assignment itself. Do not ask for approval of each action.
- Reversible UI settings changes needed by an assigned case are included in that authorization. Record and restore the original settings. Avoid changes that would trigger bulk exports, broaden enrollment or affect production.
- A normal extension reload in the test profile may be performed when required by the assignment, if the tool supports it and no write is active. If browser/MCP restart requires operator help, request that action only when needed and continue other cases first. Never kill processes, force interrupted writes, or blindly repeat a command while its earlier execution remains unresolved. Follow the adaptive retry rules below.
- Destructive operations (provider deletion, permanent purge, migration/repair, manual Vault mutation, clearing claims) require explicit case-specific scope and authorization. Do not touch production accounts, unrelated conversations, Memory, hidden reasoning, credentials, or signed URLs. Do not publish private evidence.
- If one case lacks a required capability, fixture, permission or tool, mark that case BLOCKED or NOT TESTED and continue independent cases. Ask the operator only for an action indispensable to proceeding and not already authorized. If an actual data-loss or out-of-scope write occurs, stop the affected work and preserve evidence.


### Adaptive execution and retry policy

- Ordinary retries within the authorized test environment are included in the assignment; do not ask the operator for each attempt. A UI/MCP timeout, stale element, inventory refresh, transient network error, busy Writer, or incomplete download is not by itself a product failure or proof that a command was never accepted.
- First reconcile the earlier attempt using available job/operation IDs, Monitor, receipts, download history, file readback and fresh UI state. If accepted or still progressing, wait and inspect the same operation; never resubmit a pending write. If confirmed not accepted, or terminal and safe to repeat, retry using fresh UI references. If acceptance is ambiguous, keep observing; do not replay a possibly accepted mutation. A genuinely read-only inspection or download may be repeated when no write or earlier download is active; keep distinct files/attempt IDs and verify their intended source.
- Use condition-based waits instead of one fixed short timeout. Use an observation window appropriate to actual progress, network and filesystem latency; extend while useful. Check periodically at a sensible cadence, respecting rate limits. No prescribed minimum duration. Do not equate a single timeout with terminal failure.
- Choose the number and timing of safe attempts based on observed progress, plausibility of recovery and task budget. No prescribed retry count; the tester owns this judgement. Stop repetitive attempts that show no new evidence; record why and continue independent cases. Never bypass disabled controls, force-enable DOM, alter internal state, or submit unbounded repeated requests.
- Reacquire stale UI selectors, reopen the panel, reconnect tools, refresh provider inventory via normal UI, and reload the test extension/page when safe and no write is active. A read-only filesystem check may be repeated after settling; wait for a completed download, stable size, CRC and hash before declaring an archive invalid. Reversible monitoring pauses for an isolated manual test are permitted when necessary; record before/after, restore settings, and do not pause monitoring for a test of background recovery itself.
- The tester may adapt incidental fixture counts, unique labels and ordering if the asserted invariant and scope remain unchanged. Preserve before-state bytes and identities, then derive expectations from actual fixture content. For example, append N → N+1 pairs, not necessarily 1 → 2. Verify an actual non-prefix edit/branch change from CSD/message IDs/parent links before evaluating predecessor preservation. A scenario that did not exercise the intended transition is INVALID SCENARIO / RETEST, not FAIL. If a fixture is unsuitable, use a fresh named disposable fixture and record its actual build; do not invent earlier-version provenance.
- Preserve per-attempt evidence, including time, action, acceptance/terminal status, relevant IDs, reason for retry, and final observed result. A successful retry is PASS (after retry), not a silent first-attempt PASS; retain intermittent failure evidence for reliability/UX analysis. Use FAIL only for an observed invariant violation in a valid scenario; BLOCKED for an unresolved prerequisite or tool/environment limitation; NOT TESTED for an unexecuted case. Stop affected work immediately on actual data loss, out-of-scope writes, or destructive ambiguity.
- A clean-profile case may use a new disposable QA profile if the assignment needs it and tools support it. Never alter the existing QA profile or production profiles to simulate the clean environment. If tool/operator access is indispensable, request only that action.

## 3. Repository record and reporting

Commit every full QA assignment, including intermediate and follow-up protocols, as a separate `docs/development/QA-NNNN-Topic.md` before handoff; link it from the revision plan/backlog/register. Corrections may revise the current assignment in place with Git history preserved; a new independent run gets a new ID. Keep the task self-contained. Record observed version, test ID, expected/actual, relevant evidence and PASS/FAIL/BLOCKED/NOT TESTED per case. Provide a report and relevant diagnostic files to the operator; if a download is unavailable, return the evidence in the conversation. Do not demand evidence unrelated to the case, fabricate missing evidence, publish raw private logs, or automatically close Issues. Developer owns final release qualification and acceptance.

## 4. Cross-version evidence

For any planned cross-version comparison, the producer assignment must require creation and delivery of the physical fixtures and manifest before upgrade, and the consumer must name those inputs. Apply [QA fixture handoff](QA-fixture-handoff.md). A report alone does not establish a retained baseline.

## 5. Outcome-based assignments (rev.12.13 onward)

QA is not scripted UI automation. Choose case order, fixtures and equivalent safe routes; combine cases where evidence remains independent, use natural opportunities for recovery, and adapt incidental counts or formats. Record the invariant, actual transition and evidence, not every click. Ask the operator only for indispensable actions outside current tool access or authorization. An unavailable provider does not block unrelated work. Safety boundaries, exact physical handoffs for cross-version claims and reconciliation of accepted writes are unchanged.


## 6. Capability-aware native interaction and test setup (2026-12-17)

QA-0038 demonstrated end-to-end native folder selection and Chromium permission
interaction by an explicitly authorized tester using Desktop Commander Remote
MCP on the designated Windows QA host. Do not impose an operator handoff merely
because an earlier tester lacked that tool. Where a tester has demonstrated
access and the maintainer delegates the specific native-dialog operation in
the named disposable/test environment, the tester may own the complete gesture
sequence from the in-extension action to the actual OS/browser response. Verify
the physical target before confirmation, record the actual choice and outcome;
use least-privilege permission consistent with the assigned case. A retained
grant is not new grant evidence. No fabricated grants, bypassing browser
controls, manipulating production permissions or confirming an unproven root.

If a tester cannot see or interact with an OS/browser window, avoid initiating
an expected native prompt: the operator owns the entire sequence, starting
with the extension button. If an unexpected dialog is already open, do not
replay the gesture; stop affected actions, capture available sanitized evidence
and request the operator to resolve the existing dialog. Reconcile the actual
choice, effective access, context and any accepted operation before resuming.
Mark BLOCKED if indeterminate, continue independent cases if the browser/tool
allows, and report wider blockage only if observed. No repeating a successful
grant just to manufacture another prompt.

Explicit fault-injection assignments may specify a minimal local test checkpoint
key or synthetic journal mutation on a dedicated disposable fixture/profile,
with before/after trace, exact scope and preservation/restoration of unrelated
state. This is a narrow exception to ordinary UI-only operation, not permission
to bypass admission, edit live archive state, clear arbitrary browser storage,
or manipulate actual permission state. Exercise the product recovery path
after setup and distinguish synthetic from natural upgrade evidence. Run
independent repository suites if the test host can do so; otherwise record
NOT RUN, and keep functional field evidence separate. Supply a small sanitized
evidence bundle (raw before/after bytes where relevant, receipts, logs, CRC and
hash manifest) rather than an unqualified PASS matrix.

## 7. QA Preflight — permissions and native prompts (2026-12-22, #58)

Apply at the start of each new run or changed profile/provider/scope; reuse confirmed state and do not repeat successful preflight. This is a passive, scoped readiness check, not a universal gate requiring human confirmation or CI provenance.

- Record observed installed version, browser/profile alias and scope; affected providers' effective site-access status (granted/missing/withheld/unknown), sign-in and verified test workspace as relevant; Test Vault binding/read-write status if the case needs it, current monitoring, and whether native desktop/browser UI is observable and controllable. Use available read-only UI/diagnostics; do not use permission requests or directory pickers as probes. Missing diagnostics or inaccessible data = unknown, not an invented grant. CI/build provenance remains the developer's responsibility.
- Ordinary regression uses a stable dedicated QA profile with necessary grants established explicitly before dependent cases. Test install/update, denial, revocation and regrant in a separate disposable profile when assigned. Do not broaden access beyond the named origin, grant on production profiles, or change browser policy/internal permission state to bypass native consent. Existing grant does not prove a new grant path. Chromium may regrant without another dialog: verify effective permission and actual result, not dialog presence alone.
- Distinguish host permission, provider sign-in/workspace identity, Vault/FSA access, file chooser, extension-owned confirmation and unrelated browser/provider prompt. For an expected native action, use section 6 authorized native-tool/operator sequence; never assume a DOM tool can handle browser-owned UI. Only assigned and delegated actions may be approved; verify exact site/folder and decision. If an unexpected dialog appears, record the initiating control, provider/origin or sanitized folder alias, time/version/profile and visible dialog/choice if available. Do not save private identifiers, cookies, paths or tokens.
- If already open and inaccessible, request one specific operator action to resolve it; no forced close, synthetic clicks, background approval or repeated triggering. Determine actual permission/access and job acceptance/terminal state afterward (timeout does not cancel an outstanding request). Continue other cases when possible; preserve checkpoints/receipts and original binding. Never retry an unresolved write or clear locks.
- Reporting retains PASS / FAIL / BLOCKED / NOT TESTED. Missing permission is BLOCKED with reason `BLOCKED_PERMISSION` (record host vs Vault); distinguish missing login and missing tool. Failure to observe a native choice is not a denial or product timeout. An unexpected popup on a specified no-prompt route is FAIL for that invariant, even if dependent tests are BLOCKED. A valid assigned denial case can PASS if no data access/write occurs and the UI returns to a usable state. Historical .78 A01/A07 deliberately request access from Read visible messages; do not demand the proposed successor's Grant access UI or mark that expected .78 prompt as a regression.
- On successor implementation of #58, verify no native prompts from ordinary read/export, startup/update, monitoring or background/retry; missing permission yields product-owned remediation; explicit Grant access can trigger only the intended origin; denial/cancellation leaves no automatic reprompt or capture; external revocation stops scoped work and protects existing bytes/checkpoints; other providers remain available. Native FSA grant/picker cases remain explicit and separate. Report mocked CI versus actual Chrome/Edge field evidence independently.

