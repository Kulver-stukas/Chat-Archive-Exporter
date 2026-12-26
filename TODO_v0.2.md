# CAE · Engineering backlog

27 December 2026 · B.3 · .88 baseline · QA-0059 and B4 · #71

[Status](docs/development/cae-transition/STATUS.md) · [Roadmap](docs/development/0.2.2-architecture-completion-roadmap.md) · [Decisions](docs/development/cae-transition/DECISIONS.md) · [Version history and carried work](docs/development/cae-transition/HISTORY.md)

This file lists active work and explicit deferrals. Replace completed detail with a short result and its version in History. Keep the same filename for package consumers. A checked inventory item establishes review only.

## A · Inventory complete · #80

- [x] A.1 Freeze .88 at 79b98a6 and distinguish declarations from observations.
- [x] A.2 Map 37 operations, UI and worker dependencies. Identify popup packaging and holder coverage gaps.
- [x] A.3 Compare 46 declarations with scoped evidence. Keep P2 and P4 as regression controls.
- [x] A.4 Assign [dispositions](docs/development/cae-transition/dispositions.csv) and [retirement checks](docs/development/cae-transition/retirement.csv). Carry unresolved behavior below.

## B · Existing behavior through explicit boundaries

- [x] **B1 · #79 · code** Shared admission for Current and Chats at c37410c. Verify provider and storage substitutions, source and destination, gesture, selected IDs, snapshot binding, cancel and retry. Retain existing preview and worker lifetimes. See [evidence](docs/development/cae-transition/EVIDENCE.md).
- [x] **B1 · QA-0058** Recorded 24 PASS, 0 FAIL and 14 BLOCKED across 38 rows. Nine matched PASS pairs. Native Vault parity remains open.
- [ ] **#79 #26 · field** [QA-0059](docs/development/cae-transition/QA-0059.md) P1–P3 on one machine, then Q06–08 on B and the missing Q03/Q09 parts on A and B. Preserve refusal and independent ZIP. Do not change grants to make a test pass.
- [x] **B2 · #53 #52 · code** Scoped conditional edits and Apply, common lifecycle routing, independent access facts and typed widget actions at 59ef84c. Retain R04/R05 and separate tracked checkpoints pending C2.
- [ ] **B2 · #53 #52 #81 · field** QA-0059 M1–M7 on C. Compare failed cases with B. Check interleaving, widget scope, paused reconnect, signals, metadata, exclusions and cooldown. Qualify unattended access independently with S1–S6.
- [x] **B3 · #79 #47 #54 #78 · code** At f598608, separated writer construction and context planning, scoped catalog evidence, transfer and receipt checks, exact versions, configuration origin and batch status. Nine assignments in [evidence](docs/development/cae-transition/EVIDENCE.md).
- [ ] **B3 · remaining evidence** Review QA-0059 on the original A/B/C builds before deciding which B3 field checks to add. Keep #54 recoverable source and Skill history, #78 late originals and cross-surface aliases, #47 native writer exclusion and #81 independent wake proof open.
- [ ] **B4 · #47 #46** Move direct maintenance and recovery decisions behind scoped commands. Isolate diagnostics. Keep explicit confirmation and ordinary error recovery. Verify locale-independent control flow. Document inseparable v2 calls at their source when touched.
- [ ] For each substitution record old test, replacement test, actual result and residual gap. Keep .88 behavior usable until C. No feature additions in B.

## C · Ordinary commands and one CSD/v3 runtime

- [ ] **C1 · #26 #79** Route manual saves and batches through typed receipts. Verify complete path, partial selection protection, previous generation, interrupted writes and no retargeting. Remove duplicate entry points only after equivalent ordinary actions work.
- [ ] **C2 · #53 #81** Start the [native comparison](docs/development/cae-transition/a3/access.md) with an unmodified control as soon as the physical setup is available. Prove idle and alarm wake, eligible disk delta, exclusion, pause, refusal and reconnect. Verify tracked, selected, cutoff and full discovery separately, including new and unchanged items. Test independent scopes, both providers and Chrome/Edge.
- [ ] **C3 · #54 #78** Preserve exact project instructions and user personalization, distinguish absent from empty and compare source and Skill identity separately from section text. Verify real schedules where exposed. Check late and generated files, aliases, Frame versions, mutable paths, limits and partial batches by independent readback.
- [ ] **C3 · #26 #47** Verify cold rebuild on a fresh root, validated originals and links, incomplete provider inventories, local Trash, stale review, receipt recovery, replica conflicts on two PCs and explicit recovery of the original target.
- [ ] **Exit · #48 #71** Remove legacy-only startup, jobs, compatibility wires, indexes, imports, fallback and parallel surfaces after the corresponding checks. Verify old alarms and profiles, zero v2 writes, both ZIPs, actual popup startup and release requirements. No Store submission or version change is implied.

## Deferred or conditional

- [ ] After C resume Readable Vault #77 and UX #41 #45 #46 #52. Protect edited destinations and projection dependencies meanwhile. Local editing #39 remains a separate decision.
- [ ] Keep legacy recovery #56 #72 optional. Retain the evidence for non-recoverable data. Keep Gemini/Grok #59 isolated. Preserve open provider research #40 #55 #64–70, including writable Canvas, shared projects, generated outputs and model metadata. No automatic expansion of permissions or claims.
- [ ] Preserve older research and backlog entries in the [version index](docs/development/cae-transition/HISTORY.md). An old unchecked box needs current evidence and an owner before reactivation.
