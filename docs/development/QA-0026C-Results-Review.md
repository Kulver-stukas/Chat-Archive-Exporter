# QA-0026C — field evidence review · 2026-12-13

Scope: installed 0.2.2.53 / rev.12.11.4. Operator supplied the tester report, selected QA conversation CSD, Claude selected HTML and CSD JSON, and ChatGPT selected HTML. This sanitized review records results without account IDs, conversation IDs, private labels or raw tester conversation.

| Case | Disposition | Evidence |
| --- | --- | --- |
| C01 | PASS | Claude None 0/4; Q1+Q2+A2 3/4; uncheck Q1 2/4. Counter, checkboxes and Download availability agree. |
| C02 | PASS within assignment | Two Current refreshes 16 seconds apart, reload and Current/Chats/Current retained selection and toggling; cross-provider tab return rebuilt as 4/4 consistently, then tester re-established selection as authorized. Bulk shortcuts and preview expansion survived the checked transitions. |
| C03 | PASS | Independently parsed supplied Claude HTML and CSD: one turn, two blocks/messages (Q2/A2), no Q1/A1 or Thinking text; selected IDs equal message IDs, both promptState included, A2 parent observed to Q2, Q2 preceding parent unresolved outside selection. Semantic digest recorded in HTML equals CSD digest; actual independent digest recomputation not claimed. |
| C04 | PASS | Independently parsed ChatGPT HTML: one turn, two message blocks and two index entries (Q2/A2); no Q1/A1. Tester reports counter 3/4 to 2/4 after refresh. |

Accept the scoped Current selection fix and complete the previously untested Claude B04 adjacent-turn case. No new Vault or broad capture acceptance. Runtime version independently observed in Chrome extension listing and worker manifest by tester; the installed ZIP's provenance was not independently proved.

Carried observations:
- Cross-provider return resets selection to all rows. This is distinct from stale checkbox/count divergence. In rev.14.2, define one scoped selection lifecycle for all providers: restore verified context or require explicit choice after a context reset; do not silently broaden prior user selection. No additional provider-specific state controller.
- Brief Claude BRIDGE_UNAVAILABLE after reload recovered automatically. Retain as restart/recovery evidence, not a general recovery pass.
- Header displays user name (Claude ui-profile scopeLine), while Monitor/export display workspace label. Organization suffix agrees with the supplied export identity. A label difference alone does not establish scope confusion; common UI must explicitly distinguish account/user and workspace.
- Background conflicts and queue observations remain independent of this non-mutating QA. No claims, Vault, Memory or monitoring settings were intentionally changed by the tester. Background writes were not independently audited.
- The separate QA conversation CSD is a selected projection: one omitted-prompt turn, 29 thinking messages and one answer; 29 work-log relations unresolved. This is not evidence of full source capture or a proved association defect. Do not invent parent/work-log links. Carry source-evidence review into the existing capture/graph checks if needed.

CI for runtime commit `5993a1fc2a61508d0d12be9e6601801da4f7bbbd`: regression run 49122157514, artifact 16678838854, 195 passed / 1 failed / 0 timed out. Failure in architecture-parity.test.js was an outdated .52 version fixture reference, after runtime hash verification; target selection regression passed, packaging and MV3 startup passed. Common Trash browser run 49122157532 succeeded. This review commit updates the test fixture reference only, preserves the original runtime hashes and version, and does not claim a subsequent green CI run.

Follow-up on `d9c56a00` succeeded in regression run `49131723104` and Common Trash run `49131723077`. [Storage Command](0.2.2-rev12.12.2-storage-command.md) carries ChatGPT A03, A06, verified write and recovery into [QA-0027](QA-0027-Storage-Command.md). No Store promotion.
