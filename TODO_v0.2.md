# CAE · Engineering backlog

26 December 2026 · B.1 · .88 baseline · QA-0058 and B2 · #71

[Status](docs/development/cae-transition/STATUS.md) · [Roadmap](docs/development/0.2.2-architecture-completion-roadmap.md) · [Decisions](docs/development/cae-transition/DECISIONS.md) · [Version history and carried work](docs/development/cae-transition/HISTORY.md)

This file lists active work and explicit deferrals. Replace completed detail with a short result and its version in History. Keep the same filename for package consumers. A checked inventory item establishes review only.

## A · Inventory complete · #80

- [x] A.1 Freeze .88 at 79b98a6 and distinguish declarations from observations.
- [x] A.2 Map 37 operations, UI and worker dependencies. Identify popup packaging and holder coverage gaps.
- [x] A.3 Compare 46 declarations with scoped evidence. Keep P2 and P4 as regression controls.
- [x] A.4 Assign [dispositions](docs/development/cae-transition/dispositions.csv) and [retirement checks](docs/development/cae-transition/retirement.csv). Carry unresolved behavior below.

## B · Existing behavior through explicit boundaries

- [x] **B1 · #79 · code** Shared admission for Current and Chats at c37410c. Verify provider and storage substitutions, source and destination, gesture, selected IDs, snapshot binding, cancel and retry. Retain existing preview and worker lifetimes. See [evidence](docs/development/cae-transition/EVIDENCE.md).
- [ ] **B1 · #79 #26 · field** Run [QA-0058](docs/development/cae-transition/QA-0058.md) on Chrome with actual provider accounts and disposable native folders. Compare .88 versus B.1. Resolve new failures before retiring or extending the affected path. Keep #81 separate.
- [ ] **B2 · #53 #52 #81** Isolate policy updates, alarms, view-independent status and widget commands. Interleave exclusion and timing changes. Keep scope, activation, permission, holder and cooldown independent. Keep ZIP operational during access failure.
- [ ] **B3 · #79 #54 #78** Isolate writer construction from provider observations. Preserve identity, per-item status, native representations, originals, aliases, project context and explicit unavailable fields. Keep Memory, credentials and private traces outside acquisition.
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
