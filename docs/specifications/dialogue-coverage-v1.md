# Dialogue coverage contract v1

## RES-0022 E/F · Requirements for 0.2.3

Dialogue Spine is the ordered sequence of selected user-visible turns, including turns with no text. Keep every evidenced reply, its role, sequence and occurrence markers when bytes are unavailable or files are disabled. A single turn may contain several outputs. Preserve a visible refusal, distinguish an unanswered prompt, and never infer a response from prompt count alone. Do not promote hidden tools or expand file-only selection. DEF-E-01 (#64) is an RC blocker.

[Evidence and limitations](../research/RES-0022/results-E-F.md) · Design requirements, not shipped behavior.

## Post-.81 requirements · 23 December 2026

Current and Chats must retain selected verified Q/A and text surrounding omitted objects on manual single or batch export, Vault create and update. Record missing, ambiguous, excluded, unsupported and unverified resources at the evidenced position. No bytes received does not mean an empty inventory. Keep successful files and report partial coverage. Do not expand a file-only selection, change destination, overwrite prior verified content or bypass identity, scope, cancellation and integrity checks. Verify the actual delivered ZIP or reopened Vault independently of job acceptance.

See [Working Vault v3 resources](working-vault-v3-resources.md). This amendment takes precedence for the planned 0.2.3 profile. Earlier sections retain historical context.

## Earlier contract

Scope: Provider Capability Contract v1, Common Archive Runtime and Vault v3. Introduced in v0.2.2 rev.12.9 (0.2.2.46).

## Required core and optional evidence

`conversation.read` MUST provide verified conversation identity, ordered user prompts and assistant answers, branch and revision evidence sufficient to establish completeness. The core is the complete dialogue, not every provider UI feature. Changes to UI, visible thinking summaries and artifact types MUST NOT by themselves make a positively verified current dialogue incomplete. Truncation, missing ancestors, ambiguous branch or unknown dialogue completeness MUST NOT be relabelled complete. Inaccessible material MUST NOT be inferred absent.

Dialogue completeness, remote revision currency, local byte integrity, placement metadata, visible thinking, resource-reference coverage, inventory coverage, native/derived representations and verified original bytes are independent. Optional capability failure remains visible in object status and diagnostics rather than invalidating the required core. Aggregate CSD capture completeness retains its existing meaning; it MUST NOT be set true solely because dialogue is complete. Verified current dialogue is eligible for `up to date` with a separate coverage note. Object exceptions do not establish global ATT; actual blocked operations and explicit review requirements do.

## Storage policy

Same scoped revision and unchanged semantic content is a no-op. Enrichment may be committed without adding a dialogue turn. A positively newer complete dialogue may advance when prior components are demonstrably retained, or after exact retention of the prior verified revision. Do not manufacture a merged current transcript or infer deletion from non-observation. Prior snapshots are evidence, not additional active conversations. Existing workspace, stale-revision, placement, lifecycle, local-edit, checksum and writer guard rules remain in force. Unknown same-revision changes without preservation proof remain conflicts.

Vault v2 observation-lane Markdown may include `capture_preservation_v1`, a bounded versioned digest witness of ordered CSD messages/sections, dialogue, optional components and semantic revision. It is evidence only when complete Markdown bytes match their indexed SHA-256. Identical legacy files need no rewrite. This is not a second canonical format or original-transfer proof. When required, retain exact prior verified Markdown under `_Snapshots/PreservedCoverage/<conversation-id-digest>/<sha256>.md` as indexed metadata. Verify preservation before replacement. Do not automatically retire unique evidence. Legacy or ambiguous captures lacking sufficient evidence remain conservative.

Vault v3 SHOULD represent independent dimensions, component/revision provenance and history without repeated full Markdown snapshots. Service report histories belong to the Service Journals contract.

## Implementation checkpoint

Rev.12.9 integrates common status/diagnostic projection and the observed archive path used by Claude; both writer profiles are tested with synthetic observations. ChatGPT legacy checkpoint/sync routes remain compatible, not fully converted to observed witnesses. Explicit resource-only enrichment is supported when observed evidence improves; independent resource retry scheduling, native retrieval, retention of unique coverage snapshots and per-job report migration remain open.
