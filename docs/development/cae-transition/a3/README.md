# A.3 · Provider evidence on 0.2.2.88

26 December 2026 · runtime 79b98a6 · follows A.2 at 21784f0 · #80 under #71

**A.3 complete. Stage A remains open.** A.4 owns the disposition of each path. No extension, manifest, shipping test, provider declaration, release workflow or version changed.

[Current roadmap and TODO update](PLAN.md)

## How to use this comparison

Find the provider and feature in [claims](claims.csv). Follow its operation IDs to the [A.2 caller and dependency](../a2/operation-paths.csv), its case IDs to the [31 evidence rows](evidence.csv) and its issue to the integration owner. For exact declarations, evidence keys, module paths and facets use [A.1](../provider-capabilities.csv). Controls include related and negative tests. The last column states the limits and the smallest missing check. Source excerpts, chats, user paths and identifiers are excluded.

| Evidence for the feature | ChatGPT | Claude | Meaning |
|---|---:|---:|---|
| bounded | 17 | 17 | A scoped observation exists for some part of the operation, sometimes only the setting, a provider response or a prior build. Read the limit before reusing it. |
| local | 5 | 1 | Code, fixture or local control only for the specific claim in this comparison. Adjacent UI or API evidence is insufficient. |
| absent | 1 | 3 | Explicitly not implemented in the .88 adapter contract. The provider may offer the feature. |
| unknown | 0 | 2 | No affirmative or negative adapter claim. |
| Total | 23 | 23 | The 40 implemented entries include two identities with coverage not applicable. The other 38 declare partial coverage. |

These counts measure evidence scope. None measures readiness of the integrated release. A blocked subcase does not erase an observed one. Stale or inaccessible evidence stays attached to its original conditions. QA-0055 is carried from the A.1 summary. Its test plan provides scenario definitions only.

## Differences that affect extraction

| Operation | What can be reused | What would invalidate the conclusion |
|---|---|---|
| Current, Chats, manual ZIP · #79 | Prior selection and changed-tab controls, image-only turn, DIL payload and mixed ZIP cases G1, C4, X1. Keep file-only selection and incomplete branch reporting. | Testing only Current or a visible tab. Compare equivalent selections through ordinary commands. Check ZIP contents without a root for remote inputs and reject unbound local reads. Only a full save can replace the complete path. |
| Projects and inventory · #54 | Both declare active and archived chats and owned active projects. Shared and archived projects remain unknown. ChatGPT can fall back to owned-only. Claude counts archived projects and compares the first Harmony page without enrolling them. | A successful empty archive query, an archived filter, matching counts or a first page cannot prove complete coverage. Keep contradictory membership unresolved. Compare a known active, archived and project member by identity. |
| Files and versions · #78 | ChatGPT Library and project occurrences can disagree. Claude has upload, project file, extracted doc, Frame, mutable output and chat-only paths. Preserve scoped links, explicit missing representations and validated bytes. | Treating a filename, equal hash or working download link as proof of identical origin. Preserve all placements. Compare local fixture, provider delivery and archive bytes separately. Qualify generated PNG apart from upload. |
| Configuration · #54 | Earlier direct saves and repeat history passed after .84 confirmation failures. Preserve explicit refresh, cached read, manual output, exact instructions and original acquisition through their respective routes. | Counting sections, or using one formatted snapshot to stand in for typed project inventory, Skill identity and history. Preserve an older verified field on partial failure without confusing an explicit empty value with absence. |
| Background · #53 #81 | Both declare tracked, tracked_and_new and all. ChatGPT additionally supports active scope. Claude declares workspace only. The separate working monitor at lib/working-vault.js:675–680 starts tracked only. | Inferring full reconstruction from QA-0055, settings, registration, zero queue or a held handle. Prove closed-page writes separately. Check chat exclusion and resource/section exclusion independently where supported. No new mode in B. |
| Lifecycle and storage · #53 #78 | ChatGPT presumed deletion and Claude confirmed event have different prerequisites. Local Trash is a separate command. Preserve owner checks, old generations, scope-specific cooldown, recovery and conflict refusal. | Missing pages, 403, unverified coverage or local restore cannot establish remote deletion or restoration. A synchronized root opening on two PCs does not test conflicting writers. |

Additional semantics outside the 46 rows are checked by the verifier. Both declare identification and representation, with original acquisition unimplemented, for their listed native types. ChatGPT Writing Blocks have read-only evidence, Canvas edit/reuse remains blocked and research reports have a structural regression fixture. Claude Artifact has derived-source and exact compiled-version evidence. Neither gives blanket original support. DIL is separate structured content. The 33 context pointers in the RES-0023A.1 review remain negative controls. Only user-visible summaries belong in the thinking selection.

## Two isolated .88 checks

1. [Configuration](config-probe.cjs) · [11 observations](config-results.csv). The real working command receives synthetic workspace responses and writes to fixture directories. It reads back the verified record and history. Both providers save four sections with one project, repeat unchanged and record instruction change and restoration as generations two and three. ChatGPT includes a task prompt. Claude counts an unavailable Schedules section. ChatGPT project file rename alone leaves the revision unchanged. For Claude, changing only the Skill ID or only its updated timestamp also returns unchanged. The source fields are outside the compared section text. See lib/working-vault.js:230–254,681–687, providers/chatgpt/configuration-profile.js:233–242 and providers/claude/configuration-profile.js:3–10. This checks the developer path only. It does not establish loss in a separate source job or in the provider.
2. [Uploads](batch-probe.cjs) · [six observations](batch-results.csv). Three independent Claude fixtures use normalized selected observations, a simulated reader, the working batch manager and real placement enumeration. Ten new placements end the first pass. The second pass skips ten and saves the eleventh. With only the final declared size changed to 16 MiB + 1, the second pass skips ten and leaves one unprocessed without calling the reader for it. Restoring the input restores 11 placements. See lib/working-vault.js:572–608,778–801. The 64 MiB pass budget is a separate condition. A settled batch can be partial. Do not diagnose the .87 P06 sample from this experiment. Its P04 had already read back all 16 links. Compare inherited vs direct placements, eligibility reason, revision and operation ID before retrying.

## What remains before removal

- **A.4, developer and auditor · #80 #79 #48.** Apply the [decision rule](review.md) to the 37 operation groups and shared calls. Require a substitute and a regression assertion before dropping any needed behavior. Keep the release dependency on popup.js visible until separately resolved.
- **Provider owners · #54 #78.** Bind distinct project/source evidence to typed revisions. Test a same-name replacement, one omitted field, one explicit clear and a late file. Compare exact Frame version and changed mutable output without substituting latest. Reuse C3–C6 and P2/P4. Keep availability gaps separate from accepted scope.
- **Storage and QA · #53 #81.** Run the [native control](access.md) only under the specified conditions. For C compare tracked, selected, cutoff and full eligible discovery, independent pause, unchanged scan, interrupted transaction recovery and a fresh root reconstructed without v2. Keep temporary and persistent grants separate. Do not repeat the Standalone rev.2 campaign.

## Reproduction

From the full development checkout including A.3, run `python3 docs/development/cae-transition/a3/verify.py` with Node 24.24.0 and Python 3.11 or later, assertions enabled. The verifier checks declarations, scope options, facets, evidence paths, native types and both expected CSV outputs. It runs the union of the 37 distinct declaration suites, A.2 operation controls and additional controls named in claims. On the .88 runtime **78/78 suites passed**. The earlier 250/250 reference remains separate. Results establish the exercised fixture behavior only. No new browser, live API or Drive run.

In the documentation handoff, run `python3 repo/docs/development/cae-transition/a3/verify.py --tables` to check joins without a runtime. Use SHA256SUMS to verify file contents. See [decisions](../DECISIONS.md) for scope and [status](../STATUS.md) for the next step.
