# Storage & Writer Contract v1 — rev.10.1

## RES-0022 E/F · Requirements for 0.2.3

Reject unverified or mismatched provider, account, workspace or access context before merging, queueing, indexing or reusing content. Namespace external identifiers. Require verified parent scope for historic rows or isolate them without changing originals. Revalidate scope on resume and discard stale callbacks. RC requires both visible-turn preservation and prevention of unproven historical substitution across versions, branches, conversations and accounts (#64–65).

[Evidence and limitations](../research/RES-0022/results-E-F.md) · Design requirements, not shipped behavior.

## Post-.81 requirements · 23 December 2026

For v3 resource writes, #61 requires interruption tests inside both writes in addition to completed-stage faults. Use durable intent and verified readback. Uncertain replicas remain protected. A valid zero-byte upload differs from an empty receipt. #63 requires historical placement preservation and cross-revision reuse only with evidence. Existing v2 behavior remains in force until explicit verified activation.

See [Working Vault v3 resources](working-vault-v3-resources.md). This amendment takes precedence for the planned 0.2.3 profile. Earlier sections retain historical context.

## Earlier contract

Status: initial design and pure value implementation in contracts/storage-writer.js. Not a full Storage Port or new lock protocol. #7, #10, #33; extends runtime-evidence-and-signals. Vault v2 remains authoritative.

## Boundary and protocol

The adapter supplies verified scope and normalized observations. Controllers own policy, capture, selection, scheduling, retry and requested mutation. Writer Coordinator owns admission, owner/session/operation evidence, release and recovery policy. Storage implementation owns physical root verification, logical-to-physical mapping, conditional publication and journal. UI, renderers and Activity do not grant authority.

- Scope: workspace/registry/maintenance; opaque storage-issued rootKey, and provider + workspaceId for workspace. A syntactically valid key is not physical identity proof. Derivation, alias-handle equality, mixed-version barrier and acquisition order remain rev.10.2–3. No new root identity file in this revision.
- Intent: operationId, operation enum, exact scope, bounded unique logical records, create/update/remove with explicit expectedRevision (null only for create). Logical IDs, not paths. Multi-scope coordination remains a later implementation; no implicit lock upgrade.
- Outcome: correlated scope and operationId, typed status/reason, pendingWrite, requiresAction, optional retryAt. Committed/recovered/unchanged require verified transaction/revision evidence. Noncommitted results cannot carry commit authority. Validation is structural; trusted services must actually establish the identity and receipt. Consumers verify correlation with admitted intent. Unknown is not success.
- Legacy failure observation: allowlisted fixed code/reason, not a verified outcome. VAULT_BUSY may mean global browser lock or uncertain claim. Do not infer exact scope contention, owner death, permission or user action. Library view exposes storageFailure/lastCode; clears transient evidence on successful step. No new ATT/STOP policy.

## Proposed Storage Port

| Operation | Input | Authority / result |
| --- | --- | --- |
| verifyRoot / bindScope | trusted handle or injected backend locator, verified logical scope | opaque identity + capability and compatibility evidence; passive reads never prompt |
| readCommitted / enumerate | exact scope, logical record type/ID, bounded cursor | record/revision/coverage or typed missing/unknown/error |
| prepare | validated intent, typed records/assets, expected revisions | bounded staged write set, not commit |
| admit | scope/intent, owner/session/operation | scoped admission, retry, permission or review |
| commit | admitted transaction, verified pin, expected revision | conditional publication, verify bytes/index, receipt or conflict |
| recover | exact scoped journal/claim | idempotent reconciliation, retry, or ambiguity; no age-only takeover |
| release | exact admitted operation | remove only verified own claim; separate release failure |
| registry / maintenance | explicit scope/root, approved confirmation | short root registration/maintenance barrier as required |

No unsupported atomic multi-file/distributed guarantees. Storage implementations are injected; physical v2 layout must not leak into generic controllers after migration. Existing concrete functions remain until parity tests pass. Provider/Storage Substitution is a later release gate.

## rev.12.15 extension — canonical integrity vs local revision import
[Readable Vault / local revisions](readable-vault-v1.md) extends the artifact port. One canonical authority; optional conversation-only MD/HTML derived folder without service files. Keep output root pin, exact committed projection baseline, anchors, receipts and deferred work in canonical V3. No direct provider/renderer writes. Readable Vault v1 in 0.2.3 holds externally changed output for review without importing it. Only Editable Vault in 0.3.2 may import managed MD after verifying identity, exact historical base, conditional commit and readback. Block destructive replacement. HTML and CSD mismatches are not edits; check canonical evidence before HTML regeneration, repair canonical only using verified same-generation bytes. Do not reset pending edits, local variants or integrity evidence on refresh, pause, permission change or reconnect. No automatic dual-authority migration.

For [late artifacts](csd-composite-artifacts.md#incremental-artifact-acquisition) commit independent verified payloads and scoped placements against the exact historical generation. Rebuild incoming references from committed evidence and pin their targets. A new attachment alone must leave the conversation payload and receipt untouched. Retain unresolved evidence and honor frozen selection, surface and branch. Recover without rewriting unrelated records.


## v2 Library preflight (#33)

Shared existing envelope check (schema, scoped account, item array/count, baseline timestamp, optional active account) and 15,000-item limit. Reader checks raw control-file bytes, 16 MiB; publisher checks exact UTF-8 including formatting/newline. Compact historical JSON can remain readable even when pretty serialization would exceed the cap. No truncation or implicit migration. New invalid/oversized packet rejected with VAULT_SCHEMA/LIMIT; typed resource_limit observation for the latter. Already unreadable snapshot is preserved, requires review.

Post-link/post-merge candidate validated even if unchanged. Read-only local reconciliation and another validation precede absence/lifecycle decisions. After valid lifecycle work the resulting catalog is revalidated before publication. Later local metadata expansion can still reject the final publication after a lifecycle action based on complete valid preflight evidence; preserve journal/index evidence and previous committed catalog, no false successful snapshot. Fully transactional catalog + lifecycle publication remains later Storage Port work. Validate restored staged packet before lock, validate latest existing snapshot before overwrite, check direct indexed Library writes (including import), and prepare/validate prospective Library update before explicit purge removes bytes. Existing guarded commit, hash and local-edit protection retained.

Recovery for existing oversized/corrupt snapshot: stop the affected Library monitor, preserve original bytes/indexes and backup, use read-only diagnostics; no automatic truncation or rewrite. Segmentation/repair requires reviewed migration. Keep prior valid snapshot and no absence advancement for a limited scan.

Tests include exact item/UTF-8 limits, +1, invalid scope/schema, durable/direct invalid packet, valid previous snapshot and job lifecycle preflight. Combined enumeration/real near-limit scans, full Chromium UAT, and complete Storage Port implementation remain distinct coverage.

## Indexed review and peer evidence · rev.12.15

The development V3 backend issues a new run ID for a full generation inventory. The coordinator supplies an explicit roster of distinct installation IDs. Each participant reads its local accepted jobs and polling checkpoints under the original physical binding, writes one immutable offer under the common guard, then checks its local inventory again. Offers bind the scope, logical root, run, roster digest, owner, checkpoint digest and exact pins. Return only a matching acknowledgement. A changed snapshot requires a new run. No credentials or staged bodies are exchanged.

Review needs all expected acknowledgements, a matching set of offers and an unchanged second read. Check the full chain and exact canonical payloads, join all incoming references before returning any candidates, and include pending-job lineage and exact selectors. Unknown semantics, missing evidence and conflicting scope block review. The join retains addresses and counts in memory and rereads payloads individually. The inventory itself is resumable. An interrupted join restarts from page zero.

The result is non-atomic evidence for the declared roster. An installation ID is a correlation key, not authenticated ownership. No implicit quorum, TTL eviction, downgrade, deletion or production capability follows. Only a separate lossless compressed copy with independently verified restore is exercised here. See [QA-0039](../development/QA-0039-Vault-V3.md).
