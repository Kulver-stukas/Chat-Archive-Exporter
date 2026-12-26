# CAE · Development status

**26 December 2026 · A in progress · first inventory published.** Parent #71 · active #80 · unattended access #81. Development branch `dev/v0.2.2-rev9-capability-contract`. Runtime reference **0.2.2.88 / 79b98a6**. This documentation step changes no runtime behavior.

[Decisions and step policy](DECISIONS.md) · [Roadmap](../0.2.2-architecture-completion-roadmap.md) · [TODO](../../../TODO_v0.2.md) · [Inventory](INVENTORY.md) · [Evidence](EVIDENCE.md)

| Reader | Current responsibility | Evidence to add |
|---|---|---|
| Developer | Trace static and generated actions to actual provider and worker handlers. Identify direct UI and provider control | Caller, command, owner, storage dependency and proposed disposition |
| Tester | Reuse prior cases and 250 passing native suites. No additional bulk test on Standalone rev.2 | Missing scope, observable disk result and focused test for each real gap |
| Researcher | Check differences between declared and observable provider capabilities, especially originals, projects, versions and lifecycle | Distinguish unknown, unsupported, inaccessible and verified outcomes |
| External auditor | Check coverage across controls, jobs and providers. Inspect superseded decisions and missing equivalence proof | Unmapped action, conflicting result, evidence scope and blocking consequence |

## Current problems

1. Ordinary v2 and experimental v3 paths in .88 do not yet share one set of operations. The experimental subscriber handles tracked items. Full reconstruction needs separate proof.
2. The rev.2 Chats path incorrectly depends on write access for download. Preserve the .88 standalone ZIP operation in B.
3. The loss of access in QA-0057B remains open. #81 carries the native test conditions. No further rev.2 release is scheduled.
4. Provider differences and dynamic controls remain to be traced. A cannot close from static counts alone.

## Step log

| Step | Outcome | Next |
|---|---|---|
| A.1 · 26 Dec | Accepted D01–D07. 37 scenario groups, 503 HTML control occurrences, 33 literal v3 registrations, 46 provider feature declarations. Native reference 250/250. Existing QA evidence reviewed | A.2 trace handlers, dynamic controls, worker events and provider-specific exceptions. Resolve gaps and record proposed B extractions or C retirements |

Update this page with each step. Keep decision history, roadmap, TODO, related issues, evidence and the downloadable handoff synchronized. No new runtime work is included in A.1.
