# Working Vault v3 · resource identity, backfill and recovery

## RES-0022 E/F · Requirements for 0.2.3

#65 · Require verified scope on every merge input, including retained and current rows. A composite key alone cannot make an unverified scope trustworthy. Check scope before comparisons, including cache, queue, projection and byte reuse. Reject a stale response after scope changes. Conflicting identifiers must not choose a winner by input order, including display labels (#62).

#63 #66 · Provider file IDs can identify an object without proving an immutable revision. Require version evidence or a qualified immutable binary contract plus verified local bytes and scope for network-free reuse. The 19 F observations supplied no exact-version matches. Treat mutable container paths as dated observations. Never link the current bytes to a historical occurrence solely by path. Explicitly test shared containers, missing edits and earlier branches. A proven byte match permits scoped physical sharing only. No bulk acquisition of intermediate outputs by default.

[Evidence and limitations](../research/RES-0022/results-E-F.md) · Design requirements, not shipped behavior.

Approved design direction, 23 December 2026. Target .82–.85, issues #26, #29, #40, #43, #51, #55, #60–63. [Evidence](../research/RES-0022/results-A-D.md). Requirements below describe future behavior. Names are conceptual. No change to current wire schema, release permissions or storage authority.

## Manual download integration · D22 · 29 December 2026

The [manual export contract](manual-export.md) applies these rules to proposed #83 and #84. Only a verified occurrence with matching version evidence qualifies for network-free current reuse. A dated observation remains dated even when its bytes match a current blob. Reject ambiguous aliases. A handoff needs independent archival authority and durable byte ownership. Publishing a supplement never converts a partial manual selection into full dialogue coverage. Negative observations are scoped retry hints. They confer no deletion, replacement or exclusion authority.

## Identity and evidence

| Record | Required distinction |
| --- | --- |
| Scope | Provider, account, workspace and access context. No cross-scope joins or reuse. |
| Object | Logical resource with local key. Can exist without any Library entry. |
| Alias evidence | Namespace, observed external key, target kind and key, source, observation time, validity and evidence. Object-only and version-qualified claims differ. Keep conflicting observations. |
| Version | Immutable provider revision if proven, otherwise a distinct dated observation. An unknown revision never means latest. |
| Placement | Dialogue revision, verified path, message source, element, variant and occurrence slot. Keep repeated placements. Folder membership and origination are separate relations. |
| Representation | Version, form, observed MIME, size, acquisition state and optional blob reference. Preserve originals independently of previews, source, extracted text and conversions. |
| Blob | Scoped bytes verified by SHA-256, length and receipt. Byte equality allows physical reuse only. |

A provider adapter reports scoped observations, explicit equivalences, catalog completeness and permitted acquisition routes. The common resolver owns matching, persistence and reuse. Maintain immutable evidence separately from a rebuildable, paged alias index. The bounded presentation catalog cannot certify complete placement history.

## Matching every selected occurrence

1. Resolve locally before acquisition. Look up every applicable namespace as a set. Test all permutations. Contradictory or non-unique evidence yields ambiguous, never first or last wins. An unrecognized key remains unresolved until evidence links it. Never join solely on filename, size, path, timestamps, UI label or content hash.
2. Distinguish matched, ambiguous, not_found within a complete checked scope, unknown for incomplete inventory, not_checked and unsupported. A confirmed object match does not prove version equality. Preserve authorized direct acquisition if independent evidence is sufficient. A missing catalog row cannot veto a proven upload. An unverified path alone cannot authorize a download.
3. Batch permitted refreshes when needed. No per-attachment full scans, forced Library access, downloads of excluded items or implicit dereferencing of external connectors. Never persist signed transfer URLs. Respect cancellation, permissions and cooldown. A catalog failure cannot cancel the verified selected dialogue.
4. Reuse verified bytes without network access only for an authorized, proven immutable version and required representation. Otherwise resolve a fresh route, verify actual bytes and retain acquisition evidence. Compare signature and declared type where applicable. Native download equality alone proves provider parity. Never promote converted bytes to user original solely on name or extension.
5. For a new dialogue revision, require current path membership, stable message identity, unchanged variant, occurrence and proven resource version. Add a new binding referencing existing bytes. Keep prior placements intact. Withhold ambiguous sibling or overwritten-path data. Preserve any new unbound observation separately. Never substitute the latest editable report for an earlier one.

## Publication and recovery

- Persist intent before writing, bound to root, operation, address, previous generation, expected hashes and ownership evidence. Under writer coordination recheck the physical root, authorization, replicas and observed generation before publication. Verify payload and receipt before exposing a binding. A failed publication must not expose a dangling link.
- After interruption, re-read evidence. Resume an exact operation only if ownership and preconditions remain provable. An empty service JSON may be an incomplete replica. Otherwise preserve evidence, block unsafe writes and identify safe recovery on a copy. Never remove zero-byte files by size alone. An empty user asset may be valid.
- Exercise both providers with faults inside payload and receipt writes, after_payload and after_receipt, restart and two retries. Verify unchanged prior hashes, exact record counts, readable collection, duplicate sibling directories and divergent receipts. Retain both sides of conflicts. No automatic winner or premature cleanup of shared blobs.
- Rebuild derived indexes from verified records. Bound scans and support interruption. Before activating new record types validate registry, requiredFor, hash rules, readers, rollback and mixed-client safety on replicated roots. Read old cae.storage.binary and placement records as evidence. No forced rewrite of historical JSON, automatic v2 cutover or deletion of unrecovered files.

## Backfill

Use category capability revision, gaps, changed inventory, permission state and explicit request independently of provider update time. Reparse retained evidence offline first. Fetch only unresolved permitted items with bounded retries. Record outcome, next eligible trigger and provenance. Never claim recovery from flat text alone. A missing source remains missing. Publishing a supplement changes the composed view digest, not the old dialogue hash. Regenerate only affected views. Existing manual ZIPs remain unchanged.

Acceptance requires zero duplicate acquisitions for proven stable versions, no incorrect joins across scope or branches, order-independent results, idempotent replay and no loss of earlier verified data. Test 201+ placements, revocation, removal of one placement and rebuilding an empty index. Never garbage-collect based on a single missing Library entry.
