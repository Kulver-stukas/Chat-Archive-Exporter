# CAE · Development status

**27 December 2026 · Stage B reviewed · C1 K-88 · integrated manual archive · QA-0062 pending** · #71 · Inventory #80 · Controller work #79 · Native access #81

[Backlog](../../../TODO_v0.2.md) · [Roadmap](../0.2.2-architecture-completion-roadmap.md) · [Decisions](DECISIONS.md) · [Version history](HISTORY.md)

Development branch `dev/v0.2.2-rev9-capability-contract`. Frozen .88 at 79b98a6. See [history](HISTORY.md) for A, B and earlier C.1 builds.

I-88 passed the five manual Claude observations in [QA-0061A](EVIDENCE.md). J-88 consolidated folder setup. K-88 at ce21201 plus the recovery isolation follow-up switches the ordinary Current and Chats commands to Vault v3 for ChatGPT and Claude. No v2 folder is required. ZIP is independent.

A verified path can have outstanding uploads. Inspect the job outcome and disk evidence before reporting full completion. Existing v2 tasks, subscriptions and Library operations remain distinct. Do not migrate user folders. See [D09](DECISIONS.md) for limits.

## Where to start

| Role | Current work | Evidence needed |
|---|---|---|
| Developer | C1 under #26, #78 and #79 | Evaluate QA-0062 before retiring R02/R03 and remaining shared dependencies. |
| QA · now | [QA-0062 on K-88](QA-0062.md) | Start with K01–K04 on both providers. Compare hashes and links, then verify filters, interruption and recovery. |
| QA · background | [S1–S6](a3/access.md) in C.2 | Native access, real idle and alarm wake, queue and marker after retry. |
| Provider researcher | [Claims](a3/claims.csv) and [case ledger](a3/evidence.csv) | #54 project and Skill identity, #78 generated and late files, exact versions and aliases. Separate partial results from inaccessible samples. |
| Auditor | [Dependency checks](retirement.csv), [operation map](a2/operation-paths.csv) and [checks](EVIDENCE.md) | Test the surviving caller and replacement invariant before deleting any dependency. Check the shipped package and old-profile startup. |

## Current risks

- #79. QA-0060 through E043 has 10 reported PASS, 0 FAIL, 3 BLOCKED and 89 NOT TESTED. B refused P2 at idle, C saved the marker and the corresponding idle check transfers to C.2. D enabled monitoring, paused and resumed. Its marker did not arrive in the observed interval. M1, M2, M6, M7, D1 and U1 cover limited actions.
- #53. Observe the integrated scheduler after the actual retry deadline without intervening. Do not bypass the writer lock. Check queue and stored marker again before any Pause or Resume.

- #48. The release list requires popup.js. The popup actually loads panel.js. The compatibility mapping still includes a quick message. Verify both consumers before removal.
- #81. Enabled monitoring, a worker grant and a scheduled alarm do not prove holder retention or successful disk publication. Unattended access remains unqualified.
- #53. Tracked Working Vault remains opt-in with its own checkpoint and alarm. Verify full discovery, revision confirmation, cooldown and isolation before C2 retirement.
- #54 and #78. New source and Skill identity evidence detects changes on controlled inputs. G-88 verifies selected upload retrieval on controlled inputs. Live retrieval, alias provenance, offline replay and recovery still require separate proof. A settled partial transfer still has pending items.
- #26 and #47. Writer admission, stale claims, receipt reconciliation, cold recovery and conflicting replicas remain required even when the legacy layout is removed.

The inventory closes with owners and explicit acceptance conditions. The [milestone record](HISTORY.md) preserves earlier outcomes and remaining work. Update this page in place at each step.
