# CAE · Development status

**26 December 2026 · A in progress · A.3 complete · A.4 next.** Parent #71 · active #80 · unattended access #81. Development branch `dev/v0.2.2-rev9-capability-contract`. Runtime reference **0.2.2.88 / 79b98a6**. This documentation step changes no runtime behavior.

[Decisions and step policy](DECISIONS.md) · [Roadmap](../0.2.2-architecture-completion-roadmap.md) · [TODO](../../../TODO_v0.2.md) · [Inventory](INVENTORY.md) · [Evidence](EVIDENCE.md)

| Reader | Current responsibility | Evidence to add |
|---|---|---|
| Developer | Assign A.4 dispositions at call sites using the A.2 map and A.3 limits | Caller, command, owner, storage dependency and proposed disposition |
| Tester | Reuse prior cases and 250 passing native suites. No additional bulk test on Standalone rev.2 | Missing scope, observable disk result and focused test for each real gap |
| Researcher | Check differences between declared and observable provider capabilities, especially originals, projects, versions and lifecycle | Distinguish unknown, unsupported, inaccessible and verified outcomes |
| External auditor | Check coverage across controls, jobs and providers. Inspect superseded decisions and missing equivalence proof | Unmapped action, conflicting result, evidence scope and blocking consequence |

[A.2 route map](a2/README.md) · [Diagnostic findings and decision rule](a2/PROBES.md)

[A.3 comparison](a3/README.md) · [46 claims](a3/claims.csv) · [Evidence ledger](a3/evidence.csv) · [Decision rule](a3/review.md) · [Native access protocol](a3/access.md)

[Current roadmap and TODO update](a3/PLAN.md)

## Current problems

1. Ordinary v2 and experimental v3 paths in .88 do not yet share one set of operations. The experimental subscriber handles tracked items. Full reconstruction needs separate proof.
2. The rev.2 Chats path incorrectly depends on write access for download. Preserve the .88 standalone ZIP operation in B.
3. The loss of access in QA-0057B remains open. #81 carries the native test conditions. No further rev.2 release is scheduled.
4. Partial configuration snapshots can miss changes in project source names and Skill metadata (#54). Batch settlement can coexist with unprocessed files (#78). Check typed fields, placement and eligibility separately.
5. The release workflow requires popup.js even though the popup uses panel.js. Resolve #48 before removal.

## Step log

| Step | Outcome | Next |
|---|---|---|
| A.1 · 26 Dec | Accepted D01–D07. 37 scenario groups, 503 HTML control occurrences, 33 literal v3 registrations, 46 provider feature declarations. Native reference 250/250. Existing QA evidence reviewed | A.2 trace handlers, dynamic controls, worker events and provider-specific exceptions. Resolve gaps and record proposed B extractions or C retirements |
| A.2 · 26 Dec | 37 paths, 179 selector/family pairs, 33 Working Vault routes, worker events and two isolated experiments. No product edits | A.3 provider evidence and remaining gaps. A.4 removal decisions |
| A.3 · 26 Dec | 46 declarations, 31 evidence rows, 78 passing local suites, two controlled probes. D05 testing rule accepted. No new field run | A.4 review 37 groups and mixed dependencies. Identify blockers, replacement tests and retirement conditions. Keep A active until review |

Update this page with each step. Keep decision history, roadmap, TODO, related issues, evidence and the downloadable handoff synchronized. A.1–A.3 leave the runtime unchanged.
