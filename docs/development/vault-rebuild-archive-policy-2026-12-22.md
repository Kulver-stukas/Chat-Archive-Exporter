# Vault Rebuild, Unified Archive Policy and Legacy Preservation — implementation decision

**Status** · Updated 25 December 2026. Standalone #53, #54, #71, #78. First release candidate 1.2.3.00. Rebuild is an optional module scheduled for 1.2.2.89.

## Binding policy contract for Standalone

A fresh scope defaults to full eligible history plus future items. Local activation requires explicit confirmation for this Vault, provider, account and workspace. Never broaden an old profile or enable a disabled one. Keep selected-only and created-from modes. Apply a revisioned policy atomically. Check it before enqueue, transfer, byte reuse and guarded commit. Reject stale edits and re-evaluate retries. Keep immutable history and reconcile accepted transactions separately.

| Domain | Exclusion keys | Semantics |
| --- | --- | --- |
| Chats | chats, groups | Stable ID or project/folder ancestor. Evaluate current membership at execution. Keep manual export available. |
| Library | objects, types | Use canonical ID plus proven aliases across provider Library, project, attachment and generated output. Match every stable type tag, including future items. One exclusion covers versions and representations. Never merge solely by filename or content hash. |
| Configuration | settings, sections | Stable scoped item ID or provider-mapped tab ID, independent of translation and order. Exclude the section before fetching when possible. Split combined payloads in memory and discard disallowed fields before staging, logging, indexing or export. |

An exclusion wins over selection. Removing a direct rule cannot defeat an inherited rule. Newly eligible items return to the next scan, subject to the creation window. Missing scope, capability, safety, classification or alias evidence defers processing. Never treat an omission as deletion. Saving once does not modify the policy. Exclusion leaves previously stored generations intact.

A chat exclusion suppresses discovery through that chat. An independent permitted Library occurrence remains eligible unless an object or type rule blocks it. A resource exclusion suppresses new automatic bodies, sidecars, previews and placements across all routes, even if bytes already exist. A chat can retain a reference with an explicit policy omission. Do not remove text already embedded in an eligible chat, including fenced code. Excluding code as a Library type prevents separate extraction. Restrict the chat too when the text itself must be excluded. Avoid exposing excluded source titles or private links through related objects.

Working Vault collects all eligible representations exposed by the provider. Readable selection, format support and UI size filters are independent. Memory of any scope, credentials, secrets and hidden internal tool payloads are outside capture. Adapter output must be allowlisted. Unknown sections stay unavailable until reviewed. Never infer that a raw mixed payload is safe from a UI checkbox.

QA must cover future items, duplicate aliases, group moves, overlapping rules, manual save, re-inclusion, changed policy during capture, combined settings payloads, restart, failed permissions and two scopes. In fresh full mode C is eligible. In the QA-0055 tracked reference C must remain absent.

## 1. Architectural decision

Replace the customer-facing **Vault v2 → v3 migration** with an opt-in **Vault Rebuild**. Treat v2 as an immutable legacy inventory and preservation source, not as a source for reconstructing canonical CSD. The new Working Vault v3 is created in a distinct root and populated from current provider observations via the existing Provider Capture → CSD → Storage Contract pipeline. This does **not** remove any existing storage/recovery QA gates; an interrupted rebuild must resume without corrupting either Vault. The old archive remains unchanged until an explicit post-reconciliation disposition.

**Permitted optimization:** verified binary reuse (section 6), not v2 Markdown → v3 CSD conversion.


## 2. Unified Archive Policy (extends #53)

- Scope: Vault ID + provider + account + workspace; stable object and occurrence identities. Portable, revisioned policy; local browser activation, folder access and scheduling state remain separate. Explicit consent for full-history capture, including any new provider/account.
- Modes: **Everything except exclusions** and **Selected items only**. Independently choose **Include existing items** or **Archive from now on** using validated *creation* times. Manual Save/Export does not enroll an item, alter exclusions or trigger global background capture.
- Keep separate: discovery inventory, enrollment, source freshness, capture completeness, original delivery and verified physical archive status. Saved and Excluded are independent dimensions; excluding does not delete bytes, deleting does not automatically exclude.
- Chats, Library/Files and Projects support item-level and bulk include/exclude, project inheritance, source-occurrence links and visible Saved / Not saved / Excluded (and ideally Needs saving / Up to date) filters. Preserve selected chat attachments/artifacts within CSD coverage; shared resources may have multiple legitimate references.
- Category coverage where provider capability is verified: conversations; Library & originals; project structures/sources; account/workspace/project personalization; schedules; future user-configured agents. Category scan intervals are independent, with sensible defaults and advanced controls. Recheck previously inaccessible originals, not only new metadata.
- Legacy metadata-only Library monitoring must never silently become automatic original download. Former **tracked + new** and unclear enrollment cannot silently expand to all; preview before committing a policy conversion. Disabled stays disabled. Absence from an incomplete inventory is NOT proof of user exclusion or provider deletion.
- Cross-browser policy writes require revision conflict detection; changing a category policy cannot bypass workspace or Vault writer guards. Default upgrades preserve existing effective reach until opt-in.

## 3. Dynamic Configuration (extends #54)

Render the last **saved** snapshot by default; opening a tab does not itself imply a provider refresh, a new snapshot or a successful Vault write. Separate **Refresh now** from **Export snapshot**, and report last checked, last semantic change, last saved, next check, source identity, completeness/errors and version history. Do not create a new revision when content is semantically unchanged.

Agent configuration is a **future capability-gated resource family**, not necessarily equivalent across Dots/Custom GPTs/Claude Skills/Gemini Gems. Preserve only explicitly user-defined purpose, instructions/personalization, schedules, tool and permission settings, and references to knowledge sources when provenance is verifiable. Agent transcripts follow conversation policy. **Never archive Memory** (account, project, agent), inferred user profiles, learned context, hidden runtime state, credentials, session tokens or secrets. Mixed fields must be split with source evidence or not archived. Research availability before enabling.

Suggested conceptual types: `account_configuration`, `workspace_configuration`, `project_configuration`, `scheduled_task`, `agent_configuration`, `agent_schedule`, `agent_source_reference`. These are planning names, not a mandatory immediate schema alteration.

## 4. Upgrade Assistant / initial rebuild

1. Explain incompatible Vault schemas; explicitly assure **v2 remains untouched**. Offer to import compatible archiving policy only (not payload).
2. Preview inferred legacy inclusion/exclusion, disabled / metadata-only / tracked+new behavior; distinguish intentional omission from not-yet-processed, failed or unavailable resources. If reason is unknown, flag ambiguity rather than invent an exclusion.
3. Ask for a separate writable **Working Vault v3** root; reject overlap with v2 or another managed destination; verify workspace/account identity, file access and writer ownership. User authorizes initial capture independently from installing/upgrading the extension.
4. Begin resumable, bounded background CSD acquisition; report inventory coverage, processed/verified counts, resource bytes, partials, retry and reconciliation. Percentage only once a sufficiently bounded denominator is known; no misleading completion claim. Pause/resume survives browser/worker restart and identity changes safely.
5. Offer **Readable Vault** root, disjoint from both Working and v2 roots, and **HTML** (read-only) or **Markdown** (derived, potential future editable support), or defer. Build Readable incrementally **from committed v3 CSD**, never via a second provider fetch. Support later backfill, interrupted regeneration, offline indexes and changed-file protection.
6. Only after finished and verified bounded inventory, reconcile old v2 inventory plus Trash and revisions against v3, identifying missing/provider-unavailable, inaccessible, historical, locally changed, conflicting and unverified items. Require explicit disposition decisions.

No automatic garbage collection, v2 deletion or unguarded policy conversion in the installation/update path.

## 5. Reconciliation and Legacy Vault disposition

Reconciliation is **not** merely a count of matching IDs. Verify content/versions and original resources with independently recorded evidence; an API error or partial listing cannot establish a deletion. Status taxonomy: `verified_equivalent`, `newer_provider_revision`, `partial_recovery`, `missing_at_provider` (only with complete authoritative evidence), `access_unavailable`, `legacy_revision`, `locally_modified`, `legacy_trash`, `unverified`.

Offer four explicit outcomes:

1. **Keep entire Vault v2** (safe default).
2. **Keep unrecovered content only** in a separate protected Legacy Archive.
3. **Move unrecovered content to the Readable Vault**, within a protected `Legacy Archive/` subtree (with originals, historical revisions, local edits, unavailable resources, unresolved/unverified items and old Trash).
4. **Permanently delete Vault v2**, with a distinct risk review that enumerates residual material and Trash.

The term “move” means **copy → verify bytes/hash and complete manifest → user-confirmed source removal**; never destructive rename or optimistic copy. For options 2/3 a separate explicit choice determines whether verified source files are removed afterward. Preserve originals in their original format regardless of HTML/Markdown selection. Legacy records are **not v3 canonical objects**: Readable regeneration and later edit import must not overwrite, garbage-collect or silently promote them. Include provenance, object IDs, original locations, digests where available, reconciliation rationale, manifest and recovery report. Disallow destination overlap and partial/ambiguous deletion; all destructive tests use disposable copies. “Permanent” does not guarantee secure erasure from cloud history/backups.

## 6. ChatGPT-only verified binary reuse (research / optional optimization)

Initial Store upgrade research is scoped to **ChatGPT**, because existing store users do not require legacy reuse from other providers. Keep future capability extensible, but do not expand current research to Claude/Gemini/Grok.

- Candidate types: images (generated/uploaded, Library/Images Gallery/conversations), documents **>= 400 KiB** (tunable technical threshold; not a UI preference), audio, and video only if an actual uploaded/downloadable web original is demonstrated. Project Sources and repeated Library/conversation references must deduplicate by stable identity, not filename.
- Rebuild CSD from the provider. Before downloading an eligible original, look for a v2 binary that can be **verified** as the same current original through a trustworthy content digest supplied without fetching full bytes, or documented immutable/versioned identity plus recorded provenance. Local SHA-256 alone, filename+size, provider ID alone, bare ETag or timestamps are NOT sufficient.
- If verification succeeds, copy locally through the Storage Contract, verify source and destination digests, attach fresh CSD references and record provenance. If not, use normal provider download. Never substitute an unverifiable v2 copy for current bytes.
- Research provider metadata, HEAD/digest semantics, version/immutability contract and v2 inventory fields; estimate request count, bytes avoided and verification CPU cost on disposable ChatGPT Vault samples. Do not fetch large remote payloads merely to compare hashes. Classify provider unsupported/unknown evidence explicitly.
- **Non-blocking** for v3 release: if reliable identity evidence is absent, disable optimization and use normal remote acquisition. Never compromise the complete/archive integrity gates to gain bandwidth.

## 7. Engineering sequence and QA gates

- **.77 follow-up / #53:** qualify portable Archive Policy, category scheduling, live UI state, item exclusions, old-mode preview, multiple browsers, stale revision guards and partial inventory. Keep v2 behavior until explicit v3 activation.
- **#54:** dynamic Configuration and agent schema/provenance research (no automatic agent memory extraction).
- **Before first Store Vault v3 upgrade:** implement Rebuild Assistant with separate roots, policy import preview, resumability, Readable backfill, exact receipts, reconciliation, Legacy disposition and rollback. Retain existing test requirements for Chrome/Edge, Google Drive synchronization, multiple installations, large files, crash/restart, Trash, historical revisions and storage integrity.
- **Independent research:** ChatGPT verified binary reuse, >=400 KiB documents plus images/audio/conditional video. Optional; do not make release dependent on it.
- **Release gate:** user must be able to keep v2 indefinitely; never claim “all recovered” when unresolved items exist. First Store update still subject to the roadmap's ChatGPT+Claude parity and both-vault acceptance.

## 8. Required tests

Policy matrix (all/selected × existing/from-now × saved/not saved × included/excluded), intentional vs unknown v2 omissions, project inheritance and shared file occurrences, category capability-disabled UI, changed Configuration snapshot, no Memory, agent mixed-field rejection, stale browser policy conflict, metadata-only Library preserved. Rebuild interrupted at each checkpoint, first run without legacy, wrong-account detection, v2 read-only, inaccessible provider, partial pagination, large and duplicated files, mismatched digest, absent digest fallback, Readable regeneration with protected legacy folder, Copy→Verify→Delete interruption, explicit deletion review, residual-only recovery, Vault v2 integrity unchanged until confirmed cleanup.

## 9. Documentation and issue references

- Existing #53: Archive Policy and background UX.
- Existing #54: Dynamic Configuration / Agent settings.
- New issue: Rebuild Assistant + Reconciliation + Legacy disposition.
- New issue: ChatGPT-only Verified Binary Reuse feasibility and safe fallback.
- Existing release roadmap and TODO must reference this decision, rather than treating byte-for-byte Vault migration as the default customer upgrade.
