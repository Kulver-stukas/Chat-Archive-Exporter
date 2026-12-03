# Chat Archive Exporter v0.2.0 rev.7.2 (test)

Manifest: 0.2.0.10. Active Vault Schema v2; no in-place v1 migration.

## Changes
- Same chosen Vault root. First explicit archive/configuration/Library operation registers a new workspace; each workspace has separate chat, resource, container indexes and journal. Provider/account registration uses one root file per account; root registration and workspace writes use separate cooperative claims. Browser-local Web Lock still serializes writers inside one installation.
- Old v1 directories, index, claims, journals and payloads are not imported, modified or deleted by v2 initialization. Old pending jobs are not resumed. Re-export using verified provider APIs. UI settings and monitoring defaults reset; background monitoring is opt-in. Select/confirm the existing root if the browser asks.
- Provider-authoritative refresh for known tracked records; check bytes and identity before committing. Regenerate generated Library metadata without treating a prior file/index mismatch as user editing. Older provider responses, unknown identities and changes during the commit remain guarded. Source transfers keep staged and verified checkpoints.
- Generic naming/path contract in contracts/vault-layout.js; provider-specific identity, names, categories and revision policy in the ChatGPT adapter. No new provider API operations, host permissions or browser permissions. Existing single-provider composition facade and some path-derived metadata keys remain transitional.
- Read-only v2 Integrity and transaction diagnostics. Generalized repair, legacy offline-only import, deletion/GC and UI refactoring remain deferred.

## Validation
The synthetic active writer fixture tests/vault-v2-active.test.js passed 22 assertions in a JavaScript runtime with mocked filesystem and independent writer contexts: v1 preserved; disjoint workspaces commit concurrently; same workspace guarded; colliding names; stable registered container path; provider-authoritative chat/binary/metadata replacement; aborted binary replacement; inventory/report regeneration; full scoped integrity scan. 15 committed, one aborted, zero unresolved/invalid receipts for the synthetic first workspace; all five indexed records passed SHA-256 and no missing/duplicate/unindexed records were found. Startup wiring, manifest and permission scope also checked statically. This is not a real Chromium or authenticated provider test. Historical v1 tests still contain v1 expectations; full Node/Chrome/Edge regression has not been run.

## UAT
1. Stop and update all CAE installations that can write to the same Vault. Do not run v1 writers concurrently with this preview.
2. Use the disposable copy of the existing Test Vault first. Reload unpacked extension and refresh ChatGPT pages. Confirm the same root, background monitoring off, no resurrected v1 jobs.
3. Save one chat and export one project/configuration. Inspect the new Workspace/Project paths, old tree untouched, workspace registration and scoped indexes.
4. Refresh Library inventory and download a newly available image/file. Verify inventory includes it and report commits. Run full Vault Integrity and export Writer Transactions.
5. In separate browser profiles for two workspaces, use the same disposable root and run manual exports/Library jobs concurrently. Check isolated indexes and release of workspace claims. Then test optional background monitoring independently, including Pause.
6. Send v2 integrity/transaction reports and exact error text if present. Do not delete old folders or clear a live claim.

Do not promote to Web Store or treat this preview as a completed migration before authenticated UAT.
