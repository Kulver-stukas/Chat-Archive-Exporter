# CAE · Development status

**26 December 2026 · B2 integrated · QA-0058 partial · QA-0059 ready · B3 next** · #71 · Inventory #80 · Controller work #79 · Native access #81

[Backlog](../../../TODO_v0.2.md) · [Roadmap](../0.2.2-architecture-completion-roadmap.md) · [Decisions](DECISIONS.md) · [Version history](HISTORY.md)

Development branch `dev/v0.2.2-rev9-capability-contract`. Frozen runtime 0.2.2.88 at 79b98a6. B1 runtime at c37410c9d7795cd1f8c43679fed4832b4fc9ed4e, parent 7a7251a. B2 runtime at 59ef84c1277c5a308a8b8e1e23ccb7fe08f675a9, parent a81f324. Same manifest version. No release, feature switch or runtime retirement.

Current and Chats share admission through `lib/manual-commands.js`. Provider observations, local reads, full saves and browser grants have separate checks. The existing worker owns accepted jobs. Previously the Claude snapshot worker could read a replacement binding after the view validated a folder. New ordinary Current and selected saves compare the clicked handle again before acceptance. See [test results and limits](EVIDENCE.md).

B2 routes policy mutations by provider and account. The host dispatches startup and alarms for ordinary and tracked subscriptions. Their state stays separate. Settings, Chats and widget changes are covered in [evidence](EVIDENCE.md). B2 has no live field verdict.

## Where to start

| Role | Current work | Evidence needed |
|---|---|---|
| Developer | B3 in [dispositions](dispositions.csv), #79 #54 #78 | Separate writer construction from API observations. Compare identity, revisions, originals, aliases and unavailable fields. Retain B1 and B2 controls. |
| QA | [QA-0059](QA-0059.md) on A (.88), B (B1) and C (B2) | Isolate access on one machine. Repeat the 14 blocked rows by scope, then M1–M7 on C. Keep [S1–S6](a3/access.md) separate. |
| Provider researcher | [Claims](a3/claims.csv) and [case ledger](a3/evidence.csv) | #54 project and Skill identity, #78 generated and late files, exact versions and aliases. Separate partial results from inaccessible samples. |
| Auditor | [Dependency checks](retirement.csv), [operation map](a2/operation-paths.csv) and [checks](EVIDENCE.md) | Test the surviving caller and replacement invariant before deleting any dependency. Check the shipped package and old-profile startup. |

## Current risks

- #79. QA-0058 recorded 24 PASS and 14 BLOCKED. Both providers on B refused a write in a new panel with temporary access. Machine and Chrome patch also differed. Verify same-document, new-document and explicit reconnect before attribution. Preserve the original root and independent browser download.

- #48. The release list requires popup.js. The popup actually loads panel.js. The compatibility mapping still includes a quick message. Verify both consumers before removal.
- #81. Enabled monitoring, a worker grant and a scheduled alarm do not prove holder retention or successful disk publication. Unattended access remains unqualified.
- #53. Tracked Working Vault remains opt-in with its own checkpoint and alarm. Verify full discovery, revision confirmation, cooldown and isolation before C2 retirement.
- #54 and #78. Configuration equality can miss source or Skill changes. A settled transfer can have remaining work. Require typed comparisons and placement readback.
- #26 and #47. Writer admission, stale claims, receipt reconciliation, cold recovery and conflicting replicas remain required even when the legacy layout is removed.

The inventory closes with owners and explicit acceptance conditions. The [milestone record](HISTORY.md) preserves earlier outcomes and remaining work. Update this page in place at each step.
