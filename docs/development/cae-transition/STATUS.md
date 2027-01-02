# CAE · Development status

**2 January 2027 · D41 · UI-1 and RC-A in progress** · #71 #46

[Candidate and next checks](../../ui-ux/ui-1.md) · [Audit request](../../ui-ux/Gemini-Neon-UI1-RCA.md). Chrome qualification pending. QA-0076 deferred.

## Previous status

**2 January 2027 · D40 · UI-0 design and RC inventory** · #71 #41

[UI-0](../../ui-ux/ui-0/README.md) · [AH-88](../../ui-ux/ui-0/rc.md). Next UI-1 and RC-A. QA-0076 deferred. No runtime changes.


## D39

[UI/UX register](../../ui-ux/registry.md) · [Side Panel audit](../../ui-ux/side-panel.md) · [Action matrix](../../ui-ux/actions.csv) · [Discussion log](../../ui-ux/discussions.md)

- [x] Step 5 design review. Map AH-88 and UX-1.1 by Side Panel action first. D39 supersedes the earlier review order. No runtime change.
- [ ] Agree panel context, shared rows, four capture/projection combinations and independent Working/Mirror evidence. Resolve #85 before reconnect implementation.
- [ ] Map non-developer tab workflows to their owning panel sections with instructions. Keep local snapshot and existing mirror management provider-independent. Retain opt-in Developer mode, choose layout.
- [ ] Derive frequent Popup shortcuts and widget observation from agreed panel actions. Qualify both providers and keep D38 release gates open.

## D38 · Step 4 closed as prototype · Step 5 active

[AH audit](audit-ah88.md) · [UX audit and proposals](ux-audit-ah88.md) · [34-command map](ux-command-map.csv)
- [x] QA-0081 reviewed. 2 PASS, 0 FAIL, 4 BLOCKED, 3 NOT TESTED. No release decision.
- [x] UX-0 source audit. UI-01/02/03, ACC-01/02, RD-01/02, TR-01. No runtime changes.
- [ ] UX-1 proposed first. Shared navigation and compact header, Vault with inline write recovery, offline snapshot and safe Change/Disconnect. Measure baseline first. Repeat startup with same ID, G-03 and G-04.
- [ ] UX-2 downloads and archive actions, lists, Configuration and individual projection exclusions. UX-3 Settings, Monitor, Tools, Trash and widget. Preserve provider-specific limits.
- [ ] RC gates remain open under existing IDs. #85 reconnection, #81 access, D-01, R-01, Edge and scale. Keep M4 and deferred QA-0076 visible.


## AH-88 · D37 · #77 #47 #43

QA-0080 Chrome 159 · 8 PASS, 3 FAIL, 1 BLOCKED, 3 NOT TESTED. Autonomous updates verified with persistent grants. One-time setup, no separate permission workflow. AH1 off, AH2 local notification, AH3 progress, AH4 incremental Trash, AH5 resume, AH6 restart/upgrade, AH7 QA.
- [x] QA-0081 reviewed in D38. Blocked cases retained for RC.
- [ ] Before RC qualify portable reconciliation, remote deletion evidence, direct placements, scaling, real interruption and Edge.


## AG-88 · D36 · #77 #47 #43

QA-0079 partial (6 pass, 4 fail, 4 blocked, 3 untested). AG1 neutral Snapshot, AG2 independent grants and run evidence, AG3 offline Disable, AG4 scoped local Trash notification and remote audit, AG5 Trash/restore propagation, AG6 residual and conflict diagnostics, AG7 automated disk checks.
- [x] QA-0080 reviewed. See D37 for unresolved cases.
- [ ] Before RC qualify provider deletion evidence, existing target reconciliation, direct attachments, scale, interrupted writes and Edge. Keep retired backups private.

[Architecture and regression register](REGISTRY.csv) · [Change procedure](../../../AGENTS.md) · [Backlog](../../../TODO_v0.2.md) · [Roadmap](../0.2.2-architecture-completion-roadmap.md) · [Decisions](DECISIONS.md) · [Version history](HISTORY.md)

Development branch `dev/v0.2.2-rev9-capability-contract`. Frozen .88 at 79b98a6. See [history](HISTORY.md) for A, B and earlier C.1 builds.

**Prior decisions.** [D29](DECISIONS.md#d29) accepts [C/D](audit-ac88.md) within scope. [QA-0075](EVIDENCE.md#qa0075) confirms autonomous publication, not alarm attribution. [D30](DECISIONS.md#d30) defers QA-0076. [D31](ad88-m3.md) combines M1–M3. [D34](audit-ad88.md) accepts M1–M3. M4 pending. [AE-88](ae88-readable.md) accepted for snapshots under D35.

### Earlier milestones

K-88 at bb83171 passed 16/24 QA-0062 checks. Claude K10 lost two expected original placements after restart. [Results](EVIDENCE.md) distinguish the observed symptom from a possible cause. C.1 acceptance remains open.

L-88 at a499271 with status integration at 4a211cd uses the same v3 root, revision checks and eligible upload publication for ordinary saves and chat monitoring. The folder alone does not activate monitoring. Old chat subscriptions pause. No v2 folder is needed for these chat operations. Library still requires its own folder. Project Sources scheduling is deferred. See [D10](DECISIONS.md).

QA-0063 first wave on L-88 at bf870fb verified actual alarm wake and unattended text publication on both setups. Claude L05 stalled at a maintenance claim before original recovery. Claude updates retained historical uploads without direct current links.

M-88 at 757e7ec adds restart intent, bounded contention, Tools claim review and private Configuration readback. Scheduled updates can establish fresh links from the verified immediate predecessor. No legacy retirement in this change. See [D11](DECISIONS.md).

QA-0063 final supersedes the preliminary totals. 13 PASS, 2 FAIL, 3 BLOCKED, 6 NOT TESTED. L05 and L09 remain open. The first C.3 metadata scan uses the same bound v3 folder without depending on a successful restart or a new file download. See [D12](DECISIONS.md).

O-88 implements explicit original acquisition against a verified inventory. Save a fresh inventory after N-88. Keep monitoring off during the O-88 manual tests. QA-0064 recorded 9 PASS, 1 FAIL, 2 BLOCKED and 12 NOT TESTED. Claude direct links and fresh-file controls passed. Edge M03 and interrupted operation continuity remain open. See [D13](DECISIONS.md).

W-88 removes historical service controls and their handlers from both packages, fixes active tab binding without LibraryStore and orders the two monitoring changes. [QA-0070](QA-0070.md) recorded 7/0/0/1. [D21](DECISIONS.md#d21) distinguishes distribution checks from acceptance of Standalone.

V-88 implements the technical distribution work from the original stage D within C.3. Use the packaged extension. [D20](DECISIONS.md#d20) tracks the remaining conditions. [QA-0069](QA-0069.md) recorded 10/0/0/1. See [E03 and E11–E13](EVIDENCE.md#qa0069).

U-88 starts with v3 chat and catalog scheduling and a filtered manual queue. Earlier Vault commands, stale alarms and migration sessions cannot select a v3 folder. [D19](DECISIONS.md#d19) records the admission rule. Preserve earlier profiles for upgrade qualification. The shared IndexedDB database retains its original name. No user data conversion or migration is part of this build.

T-88 provides Library, Configuration, Tools and Trash on the shared v3 binding without a legacy working directory. [D18](DECISIONS.md#d18) defines local visibility, preserved data and the remaining compatibility paths. [QA-0068](QA-0068.md) passed all seven P0 cases. T04 moves to V05. C.3 is open.

S-88 mounts one monitoring controller in both shells. See [D17](DECISIONS.md#d17) and [QA-0067](QA-0067.md). QA-0067 confirmed scoped writes with an open page. QA-0068 confirmed Claude Resume on an empty queue. Both unattended checks remain open. Browser access after closing all pages is an independent condition.

R-88 corrects the missing ChatGPT confirmation in Q01. R01 and R00 passed on Edge. R02 and R03 are blocked. See [D16](DECISIONS.md#d16) and [QA-0066B](QA-0066B.md).

Q-88 adds a reviewed scope for scheduled originals. See [D15](DECISIONS.md#d15), [QA-0066A](QA-0066A.md) and [field results](EVIDENCE.md). Acceptance remains open.

P-88 moves scheduled catalog observations and explicitly enabled original acquisition to the shared v3 writer. Chat monitoring is independent. No legacy schedule auto-enrolls. QA-0065 priority totals are 11 PASS, 0 FAIL, 5 BLOCKED and 8 NOT TESTED. File evidence covers ChatGPT Library only. See [D14](DECISIONS.md#d14).

## Where to start

| Role | Current work | Evidence needed |
|---|---|---|
| Developer | #53 #52 #81 #78 | Investigate remaining restart defects and real unattended writes before retirement. |
| QA · deferred | [QA-0076](QA-0076.md) · AC-88 | No Beta verdict. Combine later field checks when needed. |
| Manual export | [D22](DECISIONS.md#d22) · #82 first | Admission and Stop passed on X. Retain interrupted handoff, timing and quota follow-up separately from #83 and #84. |
| QA · background | [S1–S6](a3/access.md) in C.2 | Native access, real idle and alarm wake, queue and marker after retry. |
| Provider researcher | [Claims](a3/claims.csv) and [case ledger](a3/evidence.csv) | #54 project and Skill identity, #78 generated and late files, exact versions and aliases. Separate partial results from inaccessible samples. |
| Auditor | [Dependency checks](retirement.csv), [operation map](a2/operation-paths.csv) and [checks](EVIDENCE.md) | Test the surviving caller and replacement invariant before deleting any dependency. Check the shipped package and old-profile startup. |

## Current risks

- #79. QA-0060 through E043 has 10 reported PASS, 0 FAIL, 3 BLOCKED and 89 NOT TESTED. B refused P2 at idle, C saved the marker and the corresponding idle check transfers to C.2. D enabled monitoring, paused and resumed. Its marker did not arrive in the observed interval. M1, M2, M6, M7, D1 and U1 cover limited actions.
- #53. Observe the integrated scheduler after the actual retry deadline without intervening. Do not bypass the writer lock. Check queue and stored marker again before any Pause or Resume.

- #48. Keep package and release validation aligned with popup.html and its actual script. R01 is checked on both projections.
- #81. Enabled monitoring, a worker grant and a scheduled alarm do not prove holder retention or successful disk publication. M-88 confirmed Claude direct links. Use the conditional X07 access check when the corresponding browser grant is available.
- #53. Legacy and tracked-only profiles require review after upgrade. Verify full discovery, revision confirmation, cooldown and isolation before C2 retirement.
- #54 and #78. New source and Skill identity evidence detects changes on controlled inputs. K-88 verifies selected user uploads in the cases listed in Evidence. Alias provenance, offline replay and complete restart recovery still need proof. A settled partial transfer still has pending items.
- #26 and #47. Writer admission, stale claims, receipt reconciliation, cold recovery and conflicting replicas remain required even when the legacy layout is removed.

The inventory closes with owners and explicit acceptance conditions. The [milestone record](HISTORY.md) preserves earlier outcomes and remaining work. Update this page in place at each step.

## Registry history

- 2027-01-01 · [SP-1 first review](../../ui-ux/discussions.md). External prototype only, no runtime, feature status or regression verdict change. Reviewed D39 mapping, UI-01/03, TR-01, RD-02 and AH download paths. Provider-side deletion evidence still open.

- 2027-01-01 · D39 [UX-1.2 review](../../ui-ux/ux-1.2.md). Documentation of an external mockup only. Reviewed UI-01/02/03, ACC-01/02, RD-01/02, TR-01 and D39 issue register. No feature contract, runtime, QA or release state changed. Registry rows retained.

30 December 2026 · D26 step 3 · [Migration draft](v2-to-v3-migration-module-spec.md) · #72 #56 #57. Reviewed LEG-01 at 7fcc5f9 against S7, L3, RES-0028 R5 and QA-0070/71. Planning only. Keep the former route retired. No new operation, change to AA-88 or QA-0073 result.

29 December 2026 · #71 #80 #79 #82. Consolidated all 37 A.4 operations using A.2 routes, A.3 evidence, the B exit review and C decisions through D23. Baseline X-88 at 3ebb358. Review basis includes the 26 December Standalone Strategy in project Sources. QA-0071 is assigned. Its scenarios in the register are pending field evidence. This administrative change does not alter either package or require a replacement test build.

30 December 2026 · C4-Y88 at parent 3c45ab2. QA-0071 qualifies CUR-03, BAT-02 and JOB-01 at X scope. Preserve historical evidence for all 37 rows. Y implementation references identify pending field checks. The 17 partial operations remain limited as specified individually. See D24 and c-exit.md.

30 December 2026 · D26 at parent 0180f34. QA-0072E 9 PASS, 1 FAIL, 3 unrun. Reconcile Z evidence, shared consumers and AA controls. Retain previous coverage states, including all 17 partial groups, pending review.

30 December 2026 · AA harness at 217c2c0. Reviewed LIB-01/02 and UI-01. Browser test fixture only, no feature or contract change. Keep D26 evidence and counts, requalify both packaged surfaces in Actions.

31 December 2026 · D27 C4-AB88 at parent 20b7030. Reconcile AA on 7fcc5f9. Revisit BAT-01, CUR-04, TR-01, shared UI, monitoring, Files and Configuration. Retain partial evidence until independent qualification.

31 December 2026 · D28 C4-AC88 base 335131c. Reviewed AB field evidence, #9 #43 #71 #79 #81 and D27. BAT-01, UI-01/03 and CUR-04/BAT-02/03/TR-01 depend on scoped live rows. Reconcile ACC-01/02, MON-01/02/03/06, LIB-01 and CFG-01/02 for R/S and shutdown only. Retain prior field limits.

31 December 2026 · D29 AD88-PREP parent 200acfc. Registry review LEG-01, JOB-01, manual queue consumers, UI and monitoring. QA-0075 closes G-01. Keep earlier limits and historical cases.

31 December 2026 · AD88-M1 base 8e3c2aa. D30 supersedes QA-0076 ordering. MIG-01 local reader, LEG-01 historical isolation, UI and manual consumers reviewed. No readiness upgrade.

31 December 2026 · AD88-M3 base 6576a59. MIG-01/02/03 and UI, binding, catalog, configuration, shared job storage and legacy boundaries reviewed.

D32 · AD88-M3R base c12900d. MIG-01/02/03 UI-01 ACC-01/03 BAT-03 LIB-02. Partial M4 evidence. Resume the unchanged M3 plan in the same profile. No Beta verdict.

## AD88-M3S · 31 December 2026 · #72 #56 #71

D33 follows c53bf0d. Run QA-0077 on a copy of the M3R result, one voice chat and isolated M4 checks. Verify Claude and the mixed-root control. Qualify full provider pagination only with complete topology evidence. Binary voice retrieval remains unverified. Keep QA-0076 deferred and retain v2. Readable Vault follows migration qualification.

## D34 · AD88-close / AE88-R1–R5 · 31 December 2026

QA-0077 9/9. AD-88 M1–M3 accepted. #72 M4 outstanding before release — Edge, profile upgrade, parallel writers, two Drive replicas, extended Claude and detached reader. Retain v2. Track binary voice, pagination and deferred QA-0076 separately.

#77 AE-88 combines R1 existing collection audit, R2 local verification and indexes, R3 Markdown and offline HTML, R4 attachments, catalog and optional configuration, R5 repeat, interruption and edit safety. R6 QA-0078 on both providers precedes full UI redesign. Preserve #83 direct export.

## D35 · AF88-R1 · 31 December 2026

AE-88 closes as [static snapshot](audit-ae88.md). AF1–AF7 implement a combined candidate. AF1 graph transition, AF2 independent Snapshot and provider-gated mirror, AF3 stable manifest, AF4 periodic local reconciliation, AF5 visibility, conflict detection and retirement, AF6 saved catalog and configuration, AF7 status and retries. Test [QA-0079](QA-0079.md) before UX redesign. Open items include native worker lifecycle, concurrent roots, scaling, interrupted writes, WORKSPACE_CHANGED, attachment coverage and Edge. Projection policy implemented for categories and project IDs. Individual exceptions deferred to UX. See reconnection audit in ae88-readable.md. M4 and QA-0076 remain open.
