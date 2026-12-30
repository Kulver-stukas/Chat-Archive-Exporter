# Beta v3 · release review after QA-0073

30 December 2026 · D26 · #71. The maintainer requests comparable complete workflows on ChatGPT and Claude. Compare against the public [Chrome Web Store description](https://chromewebstore.google.com/detail/chat-archive-exporter/jpnelmkbbgpjfnpldfecjffhidffdpjb), 0.2.1 rev.2 (0.2.1.2, 5 December), also #22. GitHub main 0cda482 documents a different source baseline. The Store describes ChatGPT. Claude is a new independent qualification target. No binary equivalence is inferred from copy or from GitHub. Capture the installed Store version and run any direct comparison in separate profiles with independent test data.

**Current disposition — HOLD.** Decide technical exit and public replacement separately. AA-88 is an internal candidate. The current provider matrix records evidence and gaps, not a certification. Keep a capability that is genuinely unavailable upstream distinct from a missing adapter, missing proof or loss of accessible content. A public claim needs reproducible evidence for each provider. A release omitting a Store workflow needs a separate explicit scope decision.

| Baseline operation | ChatGPT | Claude | Remaining evidence before a comparable release |
|---|---|---|---|
| Current, selected messages, multi-chat ZIP without Vault | X and Y measured | X and Y measured | 01 on AA, plus project and attachment exports, cancellation and partial errors |
| Project folders, instructions, source-only and empty projects | Partial catalog and project selection | Partial project knowledge, extracted text possible | Compare actual project membership, originals and control text, including a project with no chat |
| Code, math, links, citations, reports, rich blocks | CUR-05 partial | Versions and generated outputs partial | Compare representative Markdown and attachment relationships. Never count extracted text as an original |
| Library uploads, images, generated files, linked copies | Z one 843 B original | Z metadata-only refusal | 02, original readback on both, aliases, failures, changed generations and provider-specific media. Linked alone is insufficient |
| Account, workspace, projects, schedules, export | Z six sections | Z four sections | 03, compare exact supported instructions, applicable recurrence, settings and reference lists. Exclude Memory |
| Scheduled chat and resource updates | Z limited first save in 70 s | Z limited first save in 2 s | 04/05, natural wake, retries, full discovery, tracked/new, independent sources and catalog policy. Verify data after closing pages |
| Trash, integrity, interrupted work, conflict review | Local reversible Trash. Y reconnect | Local reversible Trash. Y reconnect | Verify restore, original identity, permanent local removal coverage or explicit gap, cross-profile isolation, concurrent writers, recovery and replicas |
| Reuse existing Vault originals | Legacy migration retired | No migration qualification | #72. Protect source, explicit dry run, verified reuse, separate destination, resumability and unrecoverable inventory |
| Portable readable files after provider closure | Collection paths exist, parity open | Same | #77. Qualify Markdown tree and links, regeneration and protection of external edits. Internal CSD and a manual ZIP alone do not satisfy this workflow |
| Installation, updating and support | Test-only profile | Test-only profile | Test the actual Store artifact and production roots. Verify release permissions, retained profiles, capability report, privacy and upgrade documentation |

## Record two outcomes

1. C/D exit requires review of every P0 result, both builds, unresolved safety and data integrity issues, and the disposition of unrun tests. Keep independent native and replica evidence open. A blocking result takes precedence over the total.
2. Beta v3 requires a row-by-row decision with build, provider, evidence, explicit limitations and disposition. Use PASS, FAIL, BLOCKED, NOT TESTED or documented upstream N/A. Until substantiated, keep HOLD. No automatic publication.

Proposed sequence following technical acceptance and the readiness decision: a separate migration module (#72), then Readable Vault (#77), then full UI redesign. Do not reactivate the old writer. Keep functional corrections independent of redesign. If the review uncovers data loss, scope leakage, or broken operations, address these first. Reassess before any Store submission.
