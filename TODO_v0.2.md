# CAE · Engineering backlog

27 December 2026 · C.1 in progress · I-88 · QA-0061A · #71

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
- [x] **#79 #26 · QA-0059 intake** 15 PASS, 0 FAIL, 17 BLOCKED, 14 NOT TESTED. B passed all six Q06–Q08 repeats. [QA-0060](docs/development/cae-transition/QA-0060.md) covers the remaining work.
- [x] **B2 · #53 #52 · code** Scoped conditional edits and Apply, common lifecycle routing, independent access facts and typed widget actions at 59ef84c. Retain R04/R05 and separate tracked checkpoints pending C2.
- [ ] **B2 · #53 #52 #81** Repeat ordered P1–P3 on matched KEEP and AUTO arms, then active M1–M7 on C and D. Preserve independent ZIP and fail closed. Complete Q03/Q09 separately on A/B. S1–S6 remain independent.
- [x] **B3 · #79 #47 #54 #78 · code** At f598608, separated writer construction and context planning, scoped catalog evidence, transfer and receipt checks, exact versions, configuration origin and batch status. Nine assignments in [evidence](docs/development/cae-transition/EVIDENCE.md).
- [ ] **B3 · remaining evidence** D F1–F2 for #54 recoverable source and Skill history, #78 late originals and aliases. Preserve partial results and exclusions.
- [x] **B4 · #47 #46 #26 #79 · code** Six groups at 3d4f8cb. Scoped review, local lifecycle, journal policy, exact recovery, diagnostic projection and shared command dispatch.
- [x] **QA-0060 supplement** 102 rows and 43 events reviewed. 10 PASS, 0 FAIL, 3 BLOCKED, 89 NOT TESTED as reported. Keep the [scope limits](docs/development/cae-transition/EVIDENCE.md) with the counts.
- [ ] **#53 #81** D tracked update after the actual retry deadline without Pause. Check marker and queue separately. Retain the original concurrent-edit, paused-reconnect and metadata-only cases. Compare idle P2 on B/C/D under QA-0060A.

- [ ] **Field follow-up** D T1, R1–R3, full M2, D1 and U1. [QA-0060A](docs/development/cae-transition/QA-0060A.md) prioritizes #81 and E queue behavior.
- [x] [B exit](docs/development/cae-transition/b-exit.csv) at 36d0928. Reviewed all 34 assignments, three holds and 16 dependency decisions. Field limitations remain in force.

## C · Ordinary commands and one CSD/v3 runtime

- [x] **C1 · first increment** 5c36174 puts selected Working Vault paths and Current in the durable manual queue. Verify receipts before advancing and resume in order.
- [x] **C1 · F-88** 9203d34 verifies direct user-original placements at the exact path receipt. 89a84e2 labels test manifests. E remains the QA-0060A queue comparator.
- [x] **C1 · G-88** 2ef699e adds explicit selection of user originals on saved paths. Scope, policy, occurrence, size, local bytes and links are checked. Tested stage recovery on worker interruption and native OPFS page replacement.
- [x] **C1 · H-88** Restore an expanded view on a verified context change, compare grants and allow a granted same-entry handle for a queued task when the pinned clone reports prompt.
- [ ] **C1 · #81 #26** Run [QA-0061A](docs/development/cae-transition/QA-0061A.md) without automated panel control. H passed Claude S01–03 and S05. Preserve the remaining QA-0061 scope. Separate browser grant, document, binding, retained job, provider authorization and recovery. Reproduce the first Claude B03 pause before attributing a cause.
- [ ] **C1 · #78 #26** Defer the historical G repeat during panel stabilization. Remaining [QA-0060B](docs/development/cae-transition/QA-0060B.md) ChatGPT B01, B05–09 and Claude single-batch B08 with panel closure on G. Qualify conditional recovery, branch changes and late files.

- [ ] **C1 · #26 #79** Test E on native folders. Complete original-file and relationship preservation, selection and prior-generation protection, status and permission recovery. Switch ordinary Current and Chats only with a verified binding. Drain or quarantine old jobs, keep independent downloads and remove duplicate controls after parity.
- [ ] **C2 · #53 #81** Start the [native comparison](docs/development/cae-transition/a3/access.md) with an unmodified control as soon as the physical setup is available. Prove idle and alarm wake, eligible disk delta, exclusion, pause, refusal and reconnect. Verify tracked, selected, cutoff and full discovery separately, including new and unchanged items. Test independent scopes, both providers and Chrome/Edge.
- [ ] **C3 · #54 #78** Preserve exact project instructions and user personalization, distinguish absent from empty and compare source and Skill identity separately from section text. Verify real schedules where exposed. Check late and generated files, aliases, Frame versions, mutable paths, limits and partial batches by independent readback.
- [ ] **C3 · #26 #47** Verify cold rebuild on a fresh root, validated originals and links, incomplete provider inventories, local Trash, stale review, receipt recovery, replica conflicts on two PCs and explicit recovery of the original target.
- [ ] **Exit · #48 #71** Remove legacy-only startup, jobs, compatibility wires, indexes, imports, fallback and parallel surfaces after the corresponding checks. Verify old alarms and profiles, zero v2 writes, both ZIPs, actual popup startup and release requirements. No Store submission or version change is implied.

## Deferred or conditional

- [ ] After C resume Readable Vault #77 and UX #41 #45 #46 #52. Protect edited destinations and projection dependencies meanwhile. Local editing #39 remains a separate decision.
- [ ] Keep legacy recovery #56 #72 optional. Retain the evidence for non-recoverable data. Keep Gemini/Grok #59 isolated. Preserve open provider research #40 #55 #64–70, including writable Canvas, shared projects, generated outputs and model metadata. No automatic expansion of permissions or claims.
- [ ] Preserve older research and backlog entries in the [version index](docs/development/cae-transition/HISTORY.md). An old unchecked box needs current evidence and an owner before reactivation.
