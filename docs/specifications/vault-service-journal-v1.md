# Vault service journals v1 (rev.12.8 / Vault v3 component)

Status: developer candidate, authenticated QA and compatibility qualification required. This is a component of future Vault v3, not a change to canonical conversation representation or a v2-to-v3 migration. Issues #42, #26, #7, #41.

## 1. Stream contract

All service data that accumulates with operations MUST declare a stream policy: verified physical scope, owner, schema, stable record identity, exact byte evidence, terminality, dependencies, readers, and retention rules. Unknown or unsupported records are preserved. Mutable controls and active recovery evidence are not historical data. No service history expires solely by age. No provider API calls in compaction.

Rev.12.8 implements Writer transactions under v2. A provider-independent engine uses a scoped storage IO port. Other streams and a v3 backend MUST reuse this contract or specify an equivalent bounded scheme. Registration of each stream is reviewed code, not traversal of arbitrary JSON files.

## 2. Hierarchy and schemas

Relative to a registered Workspace:

```
.cae/transactions/tx-<UUID>.json
.cae/notebooks/transactions/nb-<SHA256>.json
.cae/journal/transactions/seg-<SHA256>.json
.cae/journal/transactions/index.json
.cae/journal/transactions/state.json
```

New blocks are UTF-8 JSON with exact original UTF-8 text inside, not reserialized receipt objects. Evidence is `{bytes,sha256}` over the exact bytes. Owner fields `provider`, `account_id`, `prefix`, `stream` MUST match scope. Content-addressed immutable block names contain the full lowercase SHA-256 of the complete block.

| Level | Schema / fields | Limits |
|---|---|---|
| L0 | `cae.write-transaction.v2`, one receipt | 64 KiB; updated more than one hour ago; eligible terminal and proven superseded |
| L1 | `cae.service-notebook.v1`, `entries:[{name,text,evidence}]` | target 1024 eligible receipts; <=16 MiB; byte-limited smaller notebooks (>=2) |
| L2 | `cae.service-journal-segment.v1`, `group_id`, `part`, `notebooks:[{name,text,evidence}]` | 256 eligible L1 notebooks older than one hour per logical group; each physical segment <=32 MiB |
| Catalog | `cae.service-journal-index.v1`, `notebooks`, `segments` maps of name to evidence | 16 MiB; active block inventory, not every receipt |
| Checkpoint | `cae.service-journal-state.v1`, `cursor`, `scan`, `pending`, `group`, `stats`, `last` | 2 MiB; continuation, not authority to delete |

A full logical L2 group represents up to 262144 receipts. Physical segments may be smaller due to bytes/time. Journal segments are append-only, never rewritten or automatically removed. At 38k receipts/week, 37 full notebooks/week and one logical group every 48 days are theoretical rates, not actual eligibility. Reducing file count does not imply equivalent disk-byte savings.

Older `cae.maintenance-receipts.v1` packs (128 entries / 16 MiB) remain readable by explicit repair and are retained in place. Conversion requires a separate verified transition.

## 3. Eligibility and exclusions

Require exact v2 UUID receipt, matching account/path, supported phase/timestamps, terminal committed or aborted state, and a strictly newer committed witness in the same `(kind,key,path)` group. Witness must still be readable loose at retirement. Preserve latest/tied proofs, directly indexed transaction IDs, pending source/purge references, unresolved/unknown/malformed/oversized/foreign records, lifecycle and unsupported job-bound receipts. Age alone is not supersession. Uncertain index/binding blocks the scope. Unrelated archive edits do not alone invalidate independently safe receipt groups.

Never remove archive content, local-edit backups, Trash payloads, source bytes, index/registration controls, claims, unknown service directories, external temporary files (`.tmp.driveupload`), v1 or other Workspaces. Require scoped Writer guard and explicit compatibility confirmation; a local lock or elapsed time alone cannot exclude old external writers. Older readers cannot reconstruct full history after compaction; upgrade before use. Full repair requires history-aware reader.

## 4. Publication and recovery

One bounded step takes an ordinary scoped Writer guard; no Vault-wide maintenance lock across alarms. Revalidate handle, owner, scope, references and guard. Stage exact expected block proof/source list/witnesses in checkpoint. Publish immutable block, read back and verify contents, publish/read back catalog, then retire exact redundant sources in bounded batches. Recheck evidence before removal. Newly referenced inputs remain. Restart uses checkpoint; already absent redundant inputs need no recapture. Missing/changed evidence, unsafe paths or exhausted bounds fail closed. Unindexed blocks may be crash duplicates; explicit repair reports them rather than inferring complete coverage.

Ordinary recovery uses required loose receipts. Explicit historical reader verifies blocks and yields one physical block at a time; reconstruction preserves duplicate/conflict detection and latest proofs, including old packs. Explicit reconstruction retains a finite 1,000,000-record safety limit; scalable historical indexing/reconstruction beyond this remains open. Routine compaction does not scan all historical segment contents. Catalog is bounded mutable control, not a rewritten journal payload. No history expiry.

## 5. Scheduling

Enable once per registered physical Workspace after confirming all participating CAE installations are compatible or stopped. Thereafter hourly automatic checks; minute alarm services pending work and fair admission across enabled scopes. Busy writers defer. Browser-local due times, durable disk continuation. Scan windows <=4096, remove <=64 per step, 20s soft processing budget, bounded name enumeration <=200000. File IO/serialization can exceed soft budget. Permission/binding failure preserves data and reports status; no automatic permission prompts. Tools offers enable, pause, refresh, schedule now and report. Counters are diagnostic, not exhaustive history verification. No new permissions.

## 6. Other growing service streams (Vault v3 requirement)

| Data class | Required stream-specific policy | rev.12.8 |
|---|---|---|
| Writer transactions | Exact terminal receipts, references, supersession | Implemented |
| Repair/migration/onboarding receipts and stage/backup/report history | Verified terminal result; no pending repair/rollback reference; necessary backups retained | Existing paths retained; integration pending |
| Durable archive/catalog/Trash/transfer job histories | Retain accepted/running/retryable payload and exact delivery/commit evidence; compact settled history only with all readers updated | Existing storage retained |
| Monitoring/activity/lifecycle diagnostics and traces | Stable event identity, sequence/cursor; preserve active conflict and delivery evidence; existing privacy redaction and bounded rings where appropriate | Existing storage retained |
| Indexes, cursors, checkpoints, registration, preferences, active claims | Bounded replacement or slots with generation/recovery protocol, not historical GC | Excluded |
| User content, originals, edit backups, Trash payloads | Separate content retention policy and explicit authorization | Excluded |

Every new accumulating service record class MUST define ownership, expected rate, size limits, compaction/retention/lookup policy, compatibility, exact retirement proof and interruption tests. No unbounded per-record-file journal without hierarchy, bounded ring or safe replacement. Archive CSD and Storage Port remain independent.

## 7. Integrity and write amplification

Separate payload discovery from indexed path verification. Recognized history subtrees do not consume payload enumeration budget; report excluded coverage (`service_history:not_scanned`) and independent discovery/indexed verification completion. Incomplete enumeration is not evidence of absence. Historical verification is separate. Suppress exact no-op index-record writes when no transaction is in flight. Do not suppress meaningful state changes or timestamps indiscriminately; quantify remaining churn by operation/kind/path. Neither compaction nor a green native test proves working-Vault Integrity.

## 8. Acceptance

QA-0023: scale at 38k+ loose records, level thresholds, exact history, interrupted publication/retirement, changed evidence/scope, active and unknown records, multi-workspace fairness, separate indexed payload hashes. Physical filesystem/cloud-sync scale, old-writer exclusion, sustained throughput and other streams remain qualification tasks. No authenticated acceptance, rev.12 closure or production release implied.
