# CAE · Development status

**27 December 2026 · B3 integrated · QA-0059 pending on B2 · B4 next** · #71 · Inventory #80 · Controller work #79 · Native access #81

[Backlog](../../../TODO_v0.2.md) · [Roadmap](../0.2.2-architecture-completion-roadmap.md) · [Decisions](DECISIONS.md) · [Version history](HISTORY.md)

Development branch `dev/v0.2.2-rev9-capability-contract`. Frozen runtime 0.2.2.88 at 79b98a6. B1 runtime at c37410c9d7795cd1f8c43679fed4832b4fc9ed4e, parent 7a7251a. B2 runtime at 59ef84c1277c5a308a8b8e1e23ccb7fe08f675a9, parent a81f324. B3 runtime at f598608cb9c733ae30c00c201f7c1435b2f61983, parent 2989525. Same manifest version. No release, feature switch or runtime retirement.

Current and Chats share admission through `lib/manual-commands.js`. Provider observations, local reads, full saves and browser grants have separate checks. The existing worker owns accepted jobs. Previously the Claude snapshot worker could read a replacement binding after the view validated a folder. New ordinary Current and selected saves compare the clicked handle again before acceptance. See [test results and limits](EVIDENCE.md).

B2 routes policy mutations by provider and account. The host dispatches startup and alarms for ordinary and tracked subscriptions. Their state stays separate. Settings, Chats and widget changes are covered in [evidence](EVIDENCE.md). B2 has no live field verdict.

B3 separates provider observations from common manual job planning, writer construction and placement checks. The direct configuration comparison now detects the three changes missed in A3 P2. The new digest cannot reconstruct source bytes or a Skill definition. [B3 evidence](EVIDENCE.md) distinguishes those results from field acceptance.

## Where to start

| Role | Current work | Evidence needed |
|---|---|---|
| Developer | B4 in [dispositions](dispositions.csv), #47 #46 #79 | Move Trash, maintenance, recovery and diagnostic decisions behind scoped commands. Keep confirmation, user recovery and UI dispatch independent. |
| QA | Continue [QA-0059](QA-0059.md) with the original A, B and C folders | Keep C on B2. Review results before preparing any further field tests. Keep [S1–S6](a3/access.md) separate. |
| Provider researcher | [Claims](a3/claims.csv) and [case ledger](a3/evidence.csv) | #54 project and Skill identity, #78 generated and late files, exact versions and aliases. Separate partial results from inaccessible samples. |
| Auditor | [Dependency checks](retirement.csv), [operation map](a2/operation-paths.csv) and [checks](EVIDENCE.md) | Test the surviving caller and replacement invariant before deleting any dependency. Check the shipped package and old-profile startup. |

## Current risks

- #79. QA-0058 recorded 24 PASS and 14 BLOCKED. Both providers on B refused a write in a new panel with temporary access. Machine and Chrome patch also differed. Verify same-document, new-document and explicit reconnect before attribution. Preserve the original root and independent browser download.

- #48. The release list requires popup.js. The popup actually loads panel.js. The compatibility mapping still includes a quick message. Verify both consumers before removal.
- #81. Enabled monitoring, a worker grant and a scheduled alarm do not prove holder retention or successful disk publication. Unattended access remains unqualified.
- #53. Tracked Working Vault remains opt-in with its own checkpoint and alarm. Verify full discovery, revision confirmation, cooldown and isolation before C2 retirement.
- #54 and #78. New source and Skill identity evidence detects changes on controlled inputs. Original retrieval, alias provenance, offline replay and recovery require separate proof. A settled partial transfer still has pending items.
- #26 and #47. Writer admission, stale claims, receipt reconciliation, cold recovery and conflicting replicas remain required even when the legacy layout is removed.

The inventory closes with owners and explicit acceptance conditions. The [milestone record](HISTORY.md) preserves earlier outcomes and remaining work. Update this page in place at each step.
