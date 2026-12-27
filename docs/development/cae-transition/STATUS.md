# CAE · Development status

**27 December 2026 · Stage B reviewed · C1 J-88 · shared browser access · QA-0061A complete** · #71 · Inventory #80 · Controller work #79 · Native access #81

[Backlog](../../../TODO_v0.2.md) · [Roadmap](../0.2.2-architecture-completion-roadmap.md) · [Decisions](DECISIONS.md) · [Version history](HISTORY.md)

Development branch `dev/v0.2.2-rev9-capability-contract`. Frozen .88 at 79b98a6. See [history](HISTORY.md) for A, B and earlier C.1 builds.

I-88 at d9d7fb9 passed all five [manual observations](EVIDENCE.md) for Claude. No panel-only repeat is required. Native unattended access stays open. J-88 consolidates v3 setup in Settings, reuses the common access primitives and removes repeated experimental menus. Root, worker and account checks remain mandatory. Monitoring and auto-close policies are unchanged.

**J-88 is transitional.** Ordinary Save to Vault still writes v2. Explicit v3 path saves still require a separate original-file step. The next change replaces both ordinary manual callers with one complete v3 operation and removes remaining duplicate actions. Do not extend v2, migrate data or enable a selectable backend. The three integrated milestones and exit criteria are in the [roadmap](../0.2.2-architecture-completion-roadmap.md).

## Where to start

| Role | Current work | Evidence needed |
|---|---|---|
| Developer | C1 under #26 and #79 | Prove path, originals, relationship, progress and recovery parity before switching ordinary commands or retiring R02/R03. |
| QA · next | QA-0062 after integrated Current and Chats | Carry incomplete ChatGPT upload checks and interrupted batches. Compare actual hashes and links on both providers. No I or J retest now. |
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
