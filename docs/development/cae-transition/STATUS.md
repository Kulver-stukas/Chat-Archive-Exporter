# CAE · Development status

**26 December 2026 · B1 integrated · QA-0058 open · B2 next** · #71 · Inventory #80 · Controller work #79 · Native access #81

[Backlog](../../../TODO_v0.2.md) · [Roadmap](../0.2.2-architecture-completion-roadmap.md) · [Decisions](DECISIONS.md) · [Version history](HISTORY.md)

Development branch `dev/v0.2.2-rev9-capability-contract`. Frozen runtime 0.2.2.88 at 79b98a6. B1 runtime at c37410c9d7795cd1f8c43679fed4832b4fc9ed4e, parent 7a7251a. Same manifest version. No release, feature switch or runtime retirement.

Current and Chats share admission through `lib/manual-commands.js`. Provider observations, local reads, full saves and browser grants have separate checks. The existing worker owns accepted jobs. Previously the Claude snapshot worker could read a replacement binding after the view validated a folder. New ordinary Current and selected saves compare the clicked handle again before acceptance. See [test results and limits](EVIDENCE.md).

## Where to start

| Role | Current work | Evidence needed |
|---|---|---|
| Developer | B2 in [dispositions](dispositions.csv), #53 #52 #81 | Isolate policy and alarms. Interleave exclusion and interval changes. Check both provider scopes, status and widget commands. Preserve B1 controls. |
| QA | Run [QA-0058](QA-0058.md) on .88 and B.1 for both providers. Compare ZIP, full save, native permission loss, cancellation and restart. Use [S1–S6](a3/access.md) for #81 when physical testing is available. | Eligible disk change before reopening CAE, observed idle and alarm wake, refusal and reconnect. No bulk rev.2 retest. |
| Provider researcher | [Claims](a3/claims.csv) and [case ledger](a3/evidence.csv) | #54 project and Skill identity, #78 generated and late files, exact versions and aliases. Separate partial results from inaccessible samples. |
| Auditor | [Dependency checks](retirement.csv), [operation map](a2/operation-paths.csv) and [checks](EVIDENCE.md) | Test the surviving caller and replacement invariant before deleting any dependency. Check the shipped package and old-profile startup. |

## Current risks

- #79. Paired live-provider and native-directory acceptance is pending. Preserve a previously full path on partial selection. Verify access loss after acceptance, visible partial outcomes and original-root recovery. Browser handoff alone cannot prove delivery.

- #48. The release list requires popup.js. The popup actually loads panel.js. The compatibility mapping still includes a quick message. Verify both consumers before removal.
- #81. Enabled monitoring, a worker grant and a scheduled alarm do not prove holder retention or successful disk publication. Unattended access remains unqualified.
- #53. The separate working subscriber starts tracked only. Prove full discovery and independent scopes before removing other scheduling paths.
- #54 and #78. Configuration equality can miss source or Skill changes. A settled transfer can have remaining work. Require typed comparisons and placement readback.
- #26 and #47. Writer admission, stale claims, receipt reconciliation, cold recovery and conflicting replicas remain required even when the legacy layout is removed.

The inventory closes with owners and explicit acceptance conditions. The [milestone record](HISTORY.md) preserves earlier outcomes and remaining work. Update this page in place at each step.
