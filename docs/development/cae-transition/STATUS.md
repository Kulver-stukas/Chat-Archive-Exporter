# CAE · Development status

**26 December 2026 · A complete · B1 next** · #71 · Inventory #80 · Controller work #79 · Native access #81

[Backlog](../../../TODO_v0.2.md) · [Roadmap](../0.2.2-architecture-completion-roadmap.md) · [Decisions](DECISIONS.md) · [Version history](HISTORY.md)

Development branch `dev/v0.2.2-rev9-capability-contract`. Frozen runtime 0.2.2.88 at 79b98a6. A.4 changed documentation and review tooling only. No B implementation, runtime retirement or release.

## Where to start

| Role | Current work | Evidence needed |
|---|---|---|
| Developer | B1 in [dispositions](dispositions.csv) and #79 | Same command through substitute provider and storage. Remote ZIP, bound local input, save, cancellation and recovery with no behavior expansion. |
| QA | Preserve the .88 comparisons. Use [S1–S6](a3/access.md) for #81 when physical testing is available. | Eligible disk change before reopening CAE, observed idle and alarm wake, refusal and reconnect. No bulk rev.2 retest. |
| Provider researcher | [Claims](a3/claims.csv) and [case ledger](a3/evidence.csv) | #54 project and Skill identity, #78 generated and late files, exact versions and aliases. Separate partial results from inaccessible samples. |
| Auditor | [Dependency checks](retirement.csv), [operation map](a2/operation-paths.csv) and [checks](EVIDENCE.md) | Test the surviving caller and replacement invariant before deleting any dependency. Check the shipped package and old-profile startup. |

## Current risks

- #48. The release list requires popup.js. The popup actually loads panel.js. The compatibility mapping still includes a quick message. Verify both consumers before removal.
- #81. Enabled monitoring, a worker grant and a scheduled alarm do not prove holder retention or successful disk publication. Unattended access remains unqualified.
- #53. The separate working subscriber starts tracked only. Prove full discovery and independent scopes before removing other scheduling paths.
- #54 and #78. Configuration equality can miss source or Skill changes. A settled transfer can have remaining work. Require typed comparisons and placement readback.
- #26 and #47. Writer admission, stale claims, receipt reconciliation, cold recovery and conflicting replicas remain required even when the legacy layout is removed.

The inventory closes with owners and explicit acceptance conditions. The [milestone record](HISTORY.md) preserves earlier outcomes and remaining work. Update this page in place at each step.
