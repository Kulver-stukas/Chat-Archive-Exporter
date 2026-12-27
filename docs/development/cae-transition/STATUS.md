# CAE · Development status

**27 December 2026 · Stage B reviewed · C1 I-88 · startup and focus · QA-0061A pending** · #71 · Inventory #80 · Controller work #79 · Native access #81

[Backlog](../../../TODO_v0.2.md) · [Roadmap](../0.2.2-architecture-completion-roadmap.md) · [Decisions](DECISIONS.md) · [Version history](HISTORY.md)

Development branch `dev/v0.2.2-rev9-capability-contract`. Frozen runtime 0.2.2.88 at 79b98a6. B1 runtime at c37410c9d7795cd1f8c43679fed4832b4fc9ed4e, parent 7a7251a. B2 runtime at 59ef84c1277c5a308a8b8e1e23ccb7fe08f675a9, parent a81f324. B3 runtime at f598608cb9c733ae30c00c201f7c1435b2f61983, parent 2989525. B4 runtime at 3d4f8cb725e2f1e7f5d621b9d07dc9de08291e37, based on c60549a. Same manifest version. No release, feature switch or runtime retirement.

Current and Chats share admission through `lib/manual-commands.js`. Provider observations, local reads, full saves and browser grants have separate checks. The existing worker owns accepted jobs. Previously the Claude snapshot worker could read a replacement binding after the view validated a folder. New ordinary Current and selected saves compare the clicked handle again before acceptance. See [test results and limits](EVIDENCE.md).

B2 routes policy mutations by provider and account. The host dispatches startup and alarms for ordinary and tracked subscriptions. Their state stays separate. Settings, Chats and widget changes are covered in [evidence](EVIDENCE.md). B2 has no live field verdict.

B3 separates provider observations from common manual job planning, writer construction and placement checks. The direct configuration comparison now detects the three changes missed in A3 P2. The new digest cannot reconstruct source bytes or a Skill definition. [B3 evidence](EVIDENCE.md) distinguishes those results from field acceptance.

B4 scopes claim review, repair and receipt operations, protects generation recovery and checks diagnostic exports. The six assignments, tests and residual risks are recorded in [evidence](EVIDENCE.md). QA-0059 applies through B2 only.

The [B exit review](b-exit.csv) accounts for 34 assigned boundaries and three holds. The first C1 increment at 5c36174e340a797dbd2e5b4646d491e8bfc18870 moves Working Vault selected paths into the durable Current queue. Ordinary saves keep their earlier route while parity is incomplete. No fallback, removal or new release.

F-88 at 9203d34 adds read-only verification of direct user originals to both explicit Working Vault path actions. Test packaging at 89a84e2 shows the build label. Use E-88 for QA-0060A. Do not replace an installation during a series. See [evidence](EVIDENCE.md) for per-revision limits.

G-88 at 2ef699e2f5640c23a0c1d1849d632d7d1ae966af adds a separate file selection and acquisition command to the existing queue. It operates only on verified saved paths. No automatic download on path save. [QA-0060B](QA-0060B.md) covers this build, while [QA-0060A](QA-0060A.md) continues separately on E. Do not replace that installation.

H-88 adds a passive refresh on verified tab changes, a permission comparison and scoped same-entry recovery for queued v3 saves. [QA-0061](QA-0061.md) compares E, G and H. The ordinary save switch and C2 remain pending. [Field review](EVIDENCE.md) distinguishes partial evidence from accepted paths.

I-88 restores a granted, verified v3 folder with the action sections collapsed. A local check cannot grant permission. Compare v2 and v3 in the same profile without panel automation before changing the ordinary route. See [field review](EVIDENCE.md).

## Where to start

| Role | Current work | Evidence needed |
|---|---|---|
| Developer | C1 under #26 and #79 | Prove path, originals, relationship, progress and recovery parity before switching ordinary commands or retiring R02/R03. |
| QA · G-88 | [QA-0060B](QA-0060B.md) | Hold historical G repeats. ChatGPT B01, B05–B09 and Claude combined B08 incomplete. |
| QA · H-88 | [QA-0061](QA-0061.md) | Claude S01–03, S05 passed on H. ChatGPT and conditional tests pending. |
| QA · I-88 | [QA-0061A](QA-0061A.md) | Five manual observations comparing R and W on Claude. Stop at the first unexpected closure. |
| QA | [QA-0060A](QA-0060A.md) | E queues passed on both providers. Preserve A02/A05 limitations and untested A07/A09. Keep [S1–S6](a3/access.md) separate. |
| Provider researcher | [Claims](a3/claims.csv) and [case ledger](a3/evidence.csv) | #54 project and Skill identity, #78 generated and late files, exact versions and aliases. Separate partial results from inaccessible samples. |
| Auditor | [Dependency checks](retirement.csv), [operation map](a2/operation-paths.csv) and [checks](EVIDENCE.md) | Test the surviving caller and replacement invariant before deleting any dependency. Check the shipped package and old-profile startup. |

## Current risks

- #79. QA-0060 through E043 has 10 reported PASS, 0 FAIL, 3 BLOCKED and 89 NOT TESTED. B refused P2 at idle, C saved the marker and D still needs an ordered repeat. D enabled monitoring, paused and resumed. Its marker did not arrive in the observed interval. M1, M2, M6, M7, D1 and U1 cover limited actions.
- #53. Observe D after the actual retry deadline without intervening. Do not bypass the writer lock. Check queue and stored marker again before any Pause or Resume.

- #48. The release list requires popup.js. The popup actually loads panel.js. The compatibility mapping still includes a quick message. Verify both consumers before removal.
- #81. Enabled monitoring, a worker grant and a scheduled alarm do not prove holder retention or successful disk publication. Unattended access remains unqualified.
- #53. Tracked Working Vault remains opt-in with its own checkpoint and alarm. Verify full discovery, revision confirmation, cooldown and isolation before C2 retirement.
- #54 and #78. New source and Skill identity evidence detects changes on controlled inputs. G-88 verifies selected upload retrieval on controlled inputs. Live retrieval, alias provenance, offline replay and recovery still require separate proof. A settled partial transfer still has pending items.
- #26 and #47. Writer admission, stale claims, receipt reconciliation, cold recovery and conflicting replicas remain required even when the legacy layout is removed.

The inventory closes with owners and explicit acceptance conditions. The [milestone record](HISTORY.md) preserves earlier outcomes and remaining work. Update this page in place at each step.
