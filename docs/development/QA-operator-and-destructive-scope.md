# Common QA handoff — practical testing and scope

Revised 2026-12-12 following the QA-0025A blocked starts. This rule supersedes contradictory preflight, provenance and repeated-confirmation requirements in earlier QA assignments and related documents, including when those assignments are resumed. Historical release records remain unchanged.

## 1. Start testing

- The maintainer's handoff of a QA task authorizes the ordinary non-destructive actions described in it within the established test environment. Reuse an already confirmed test profile, workspaces, Vault and MCP connections. Do not demand a new confirmation or repeat an already successful preflight.
- The tester records the installed extension version and observed environment using available tools. If version/scope is visibly wrong or a tool actually fails, report the specific problem and continue independent cases where possible.
- Commit SHA, Actions run/artifact ID, package hash and exact installed-byte provenance belong to the developer's build/release record. Record them if already supplied or independently available; otherwise say "not verified". Missing provenance, GitHub access, or CI metadata **never blocks functional QA**, including authorized fixture creation and exports. The developer, not the tester, reconciles build identity and CI before final release approval.
- A maintainer's confirmation that the requested version is installed is sufficient to start QA. Test results are attributed to the observed runtime version, not an unverified commit. CI failure or unknown CI is a release qualification issue, not a reason to refuse to collect field evidence.

## 2. Scope and autonomy

- Within the designated test accounts and Test Vault, routine UI inspection, diagnostics, reading test files/indices/receipts, creating and editing named test fixtures, saving/exporting those fixtures, and observing current monitoring are authorized by the assignment itself. Do not ask for approval of each action.
- Reversible UI settings changes needed by an assigned case are included in that authorization. Record and restore the original settings. Avoid changes that would trigger bulk exports, broaden enrollment or affect production.
- A normal extension reload in the test profile may be performed when required by the assignment, if the tool supports it and no write is active. If browser/MCP restart requires operator help, request that action only when needed and continue other cases first. Never kill processes, force interrupted writes, or retry a hung command.
- Destructive operations (provider deletion, permanent purge, migration/repair, manual Vault mutation, clearing claims) require explicit case-specific scope and authorization. Do not touch production accounts, unrelated conversations, Memory, hidden reasoning, credentials, or signed URLs. Do not publish private evidence.
- If one case lacks a required capability, fixture, permission or tool, mark that case BLOCKED or NOT TESTED and continue independent cases. Ask the operator only for an action indispensable to proceeding and not already authorized. If an actual data-loss or out-of-scope write occurs, stop the affected work and preserve evidence.

## 3. Repository record and reporting

Commit every full QA assignment, including intermediate and follow-up protocols, as a separate `docs/development/QA-NNNN-Topic.md` before handoff; link it from the revision plan/backlog/register. Corrections may revise the current assignment in place with Git history preserved; a new independent run gets a new ID. Keep the task self-contained. Record observed version, test ID, expected/actual, relevant evidence and PASS/FAIL/BLOCKED/NOT TESTED per case. Provide a report and relevant diagnostic files to the operator; if a download is unavailable, return the evidence in the conversation. Do not demand evidence unrelated to the case, fabricate missing evidence, publish raw private logs, or automatically close Issues. Developer owns final release qualification and acceptance.

## 4. Cross-version evidence

For any planned cross-version comparison, the producer assignment must require creation and delivery of the physical fixtures and manifest before upgrade, and the consumer must name those inputs. Apply [QA fixture handoff](QA-fixture-handoff.md). A report alone does not establish a retained baseline.
