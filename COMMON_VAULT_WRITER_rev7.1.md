# Common Vault Writer — rev.7.1

> Historical implementation record. The current plan is to activate v2 directly in rev.7.2, without repairing or converting v1; generalized maintenance follows in rev.7.3 on v2 only. Provider-authoritative replacement supersedes the old local-edit preservation policy. See VAULT_SCHEMA_V2.md and TODO_v0.2.md.

## Active format and scope

V1 paths and index formats remain active. Manual export, background chat/source/configuration, Library archive and inventories, preferences and portable activity receipts use a common guarded write boundary in lib/vault.js. The existing global provider index remains a shared mutable dependency, so resource-granular concurrent commits are not activated yet. Local Web Locks are supplemented by the cross-profile writer-claim directory. Do not run mixed versions or clear a live claim. The protocol assumes coherent local filesystem visibility; no OS-wide atomic CAS is claimed. Exclusive writable mode is requested but older Chromium can ignore it. General v2 persistence remains rev.7.3.

## Commit protocol

1. Verify account, Vault binding, local lock and cross-profile claim.
2. Compare the expected record to the latest on-disk record. Merge only the intended key into that latest snapshot, retaining unrelated records. Reject same-key stale revisions. The index snapshot includes the exact bytes/hash before the intended mutation.
3. Before changing a physical payload, persist a prepared receipt with scoped identity, path, previous evidence and intended size/hash where known. Stream original Source bytes; persist a data_ready checkpoint before close. The pending source index remains compatible with v1 and links to its receipt.
4. Verify ownership and exact previous physical bytes before closing a writable stream. Verify intended size and SHA-256 against the resulting actual file. If a write or verification fails, do not claim a successful commit.
5. For indexed content, persist the expected index file hashes before committing the fresh index snapshot; verify that snapshot at the write boundary and read it back. Recheck the payload across the index commit. Only then mark the receipt committed. For a legacy quarantine copy, verify the destination and index before removing the original. Uncertain or divergent data is preserved.

## Durable transaction evidence

`ChatGPT/.chat-archive/transactions/<account-id>/tx-<UUID>.json`, schema `cae.write-transaction.v1`. Phases: prepared, data_ready, data_verified, index_committed (legacy source quarantine), committed, aborted. Index-only writes also create receipts. The transaction evidence includes ID, account ID, operation, kind, key, path, before/intended byte counts and hashes, timestamps, and latest attempted index commit evidence. No message bodies, provider responses or credentials. A crash can leave an earlier phase even if later disk actions succeeded; reconcile with actual bytes and index in rev.7.2. No general recovery executor or automatic pruning; terminal records are retained on disk for now. Diagnostic export scans at most 20,000 journal entries; returns at most 100 recent terminal entries and 2,000 unresolved entries, marking incomplete/truncated results. A full migration must revalidate evidence before execution. Existing pending-source recovery is retained when the independently staged checksum and actual bytes match. A new journal identity mismatch stops the writer. Local user changes are preserved.

## Remaining work

Rev.7.2 explicitly classifies and recovers old missing index entries, pending transactions and divergent generated metadata, plus unresolved new journal receipts. It must not infer identity solely from a filename or silently adopt edited content. Rev.7.3 activates the v2 directory registry, per-workspace index authority, verified migration and rollback. Never use legacy writers on a migrated Vault. The rev.7.1 test is a precursor, not proof of cross-browser atomicity or recovery under every crash point.
