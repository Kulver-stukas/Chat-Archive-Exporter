# Chat Archive Exporter v0.2.0 rev.7.1 (0.2.0.9)

Common Vault Writer preview. Base rev.6, ChatGPT only. Do not mix old and new writers on the same Vault. Existing v1 data layout and index schemas remain active.

- All active archive entry points (manual, sync, Library, Sources, generated metadata, settings, activity) explicitly require the shared writer guard. Shared ownership and exact previous file bytes are rechecked before a swap, with file readback verification after close. The writer requests exclusive writable mode where supported.
- The legacy global and workspace chat indexes commit a delta against a freshly read index. Disjoint entries from a newer snapshot are preserved; a stale update of the same key or a changed index snapshot is refused. This is not an atomic filesystem CAS; the cross-profile protocol remains cooperative.
- Never remove a prior claim merely because it has the same persistent installation ID. A copied browser profile can share that ID. A stale claim requires explicit review and confirmation that other writers have stopped.
- Write-ahead transaction receipts are kept in ChatGPT/.chat-archive/transactions/<account-id>/tx-<UUID>.json. They contain IDs, paths, phases and checksum evidence, not bodies, original asset bytes, remote URLs or credentials. The journal is v1-compatible, separate from the active index. The before/after index checksum is recorded before index commit. Source pending records may carry a transaction_id.
- Tools → Writer transactions exports a read-only scope-filtered report. An unresolved receipt is not evidence of successful commit. No automatic journal cleanup or general replay is included; the existing verified pending Source recovery remains available during ordinary export.
- Preserve conflicting local chat files. The single intentionally edited field-test conversation must remain untouched. No local history/diff/merge feature.
- Migration dry run now includes writer-claim evidence and journal blockers, and compares current chat titles using the existing filename normalizer.
- No schema migration, historical recovery, new provider, permissions or endpoints. The two deferred popup/widget UI bugs are not addressed.

See COMMON_VAULT_WRITER_rev7.1.md, TEST_REPORT_v0.2.0-rev7.1.md and UAT_v0.2.0-rev7.1.md. Diagnostic preview, not a store release.
