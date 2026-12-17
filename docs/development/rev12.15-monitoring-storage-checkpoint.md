# rev.12.15 — background Storage Contract and monitoring unit checkpoint

18 December 2026. Development only; not a .72 release or external QA handoff.

## Decisions from the conceptual proposal

- One CSD protocol, typed artifacts and optional extensions. Storage profiles
  express capabilities of the same Storage Contract, not separate CSD
  formats or provider-specific plans. The registry now declares requirements
  for `mirror`, `readable_ro` and `full_editable`. No browser backend has
  passed any complete profile: generation history is not safe retention,
  editable projection is not yet a qualified bidirectional archive.
- Explicit physical-root admission. V2 remains authoritative for existing
  users. Copy-only V2→V3, explicit downgrade/reconciliation and safe pruning
  are future gates; no migration or deletion is admitted by this checkpoint.
- Shared monitoring settings command, separate lane execution and receipts.
  Do not treat a Library inventory accepted for later monitoring as already
  enabled. No provider-specific tariff policy or duplication of writer logic.

## Executable slice

The existing polling controller has a trusted, internal `enableTyped`
entrypoint for a separately initialized V3 test root. Worker UI messages
cannot select it, or switch an existing V2 checkpoint to V3. The typed scope
pins provider/workspace, namespace, marker root ID, browser physical root,
operation ID, observed inventory revision and placement. The actual polling
capture service uses the Storage Port rather than V2 Markdown publication.
The existing manual-store IndexedDB holds one typed slot per monitor handle;
the intent is accepted before provider capture, its CSD is staged before
publication, the exact receipt is acknowledged before queue cursor advance,
and stage release follows durable outer acknowledgement. Recovery after a
published receipt reuses staged bytes. No new provider read after staging.
A missing accepted slot, wrong handle, unknown directory or unverified
placement is a failure, not an empty result or new capture.

Development enumeration validates scoped receipt chains and current payloads
and is bounded to 1,000 records / 32 MiB. This is not the production head
index, retention, streaming reindex or 38,000-record scale proof. Typed
automatic Trash is not enabled. Production ChatGPT still uses its legacy
monitor engine; tests exercise the common polling controller with both
provider-normalized captures. Production polling remains V2.

The Worker `monitoring/apply` and `monitoring/inspect` commands maintain
one scope-keyed desired unit and report lane readback. Chat and Sources use
the existing chat policy (Sources requires Chat and implemented capability);
Library is independent. Normal Settings Apply on popup and side panel
submits this unit. Changes are validated before admission, disables require
no provider authentication, enabling verifies the current physical root.
Partial success is preserved, retries are idempotent and a pending baseline
is not effective enablement. Explicit portable-settings restoration and
quick Pause/Resume retain their existing specialized controls; actual capture
schedulers and their existing status/diagnostic paths remain authoritative.
No background auto-replay of an incomplete Apply across roots.

## Stop / reconfigure and head scan checkpoint (18 December)

- A shared cooperative local-drain primitive is used by the production
  ChatGPT V2 spool and development V3 polling. Disable is persisted before
  the drain. Only already staged bytes can be published; an accepted intent
  without bytes is retained. No provider authentication, inventory or body
  acquisition is entered by the drain. Repeated Pause can reconcile after
  access returns; changed enrollment attempts the same settlement before
  its new admission. An unavailable/busy original Vault leaves buffered
  data and conflicts intact. An unrelated root cannot be substituted.
- A local drain starts with an 8-second cooperative budget, checks before
  starting further work, and never aborts a physical publication or throws
  away a verified receipt because the deadline elapsed during I/O. V2
  admits at most two staged items per pass; V3 admits only the accepted slot.
  A busy manual snapshot queue is refused without waiting. This is **not**
  a hard wall-clock cancellation of in-flight browser I/O or the serialized
  controller's existing provider operation. A failed drain is diagnostic
  state, not an activation or a reason to rollback already committed writes.
- The typed Storage Port now offers a scoped `scanHeads(kind,{batchSize})`
  stream for offline derived indexing. It reads generation receipts, not
  CSD bodies; validates the chain, identity, root and receipt digests;
  yields at most 256 heads per frame; and emits a terminal completion frame
  only after checking the root and directory-name inventory. Limits: 50,000
  root record directories, 200,000 scoped generation receipts.
  Frames explicitly report `receipts_only` and `non_atomic` evidence.
  Existing generations can change during traversal; a corrupt/missing
  payload is not certified by its receipt. A consumer must read the
  selected canonical payload before treating it as current or complete.
  At that checkpoint there was no persisted head cache. The subsequent
  checkpoint below adds a derived index but still no production V2 change
  or automatic lifecycle inference.
- Scale fixture: 38,000 synthetic scoped heads and 17 excluded share heads
  without CSD payloads, 149 bounded frames; separate fault scenarios check
  wrong handle, access denial, unknown directory, missing/corrupt bytes,
  interruption and replay without reacquisition. Native test exercises
  receipt scan and local-only replay on actual OPFS/IDB handles; mock-scale
  results do not prove real disk/cloud sync performance.

## Persistent derived head index (18 December, second checkpoint)

The V3 backend now owns a recoverable conversation index in
`.cae/head-index/<scope-digest>/`, isolated by provider, workspace,
namespace, kind and marker root ID. It consists of a checksummed manifest,
an inventory-name snapshot for rebuild, and at most 256 shards with two
alternating slots per shard (up to 512 shard files). No CSD payload,
provider observation, revision receipt, local edit, or lifecycle data is
deleted or moved by this index.

- `headIndex` returns either `building` (durable cursor; no partial
  collection exposed) or `ready` with **derived_only** evidence. A slice
  admits up to 256 record directories by default (512 optional), checks an
  8-second cooperative time budget and 32 MiB of admitted body bytes (one
  first record up to the 48 MiB CSD limit). It saves the inventory snapshot
  once; it checks actual directory-name membership at completion, not
  once per continuation. A changed inventory restarts reconstruction.
  Receipt and root limits remain 50,000 directories / 200,000 receipts per
  rebuild. A missing/corrupt payload retains its receipt but no materialized
  summary. An unknown or invalid receipt is not an empty archive.
- A canonical conversation commit first persists a dirty manifest with the
  exact affected identity after staging the bytes but **before** publishing
  its generation receipt. It then publishes and verifies the receipt,
  writes the alternate shard and switches the manifest pointer. Interruption
  before/after the receipt or after the shard leaves the older pointer or
  dirty intent; reconciliation uses current verified physical evidence,
  not a new provider capture. An interrupted rebuild retains its last
  committed cursor; invalid/missing derived shards require reconstruction.
  A different compliant write invalidates partial reconstruction before
  receipt admission. The index changes only under the existing Writer guard.
- Provider-neutral cached summaries are projected from validated dialogue
  CSD and never constitute fresh readback. Ready reads validate manifests
  and shards without reading all CSD bodies; check root directory membership
  at provider inventory boundaries. Membership uses count plus XOR of the
  record-directory digests as a change detector, not as a cryptographic
  proof of CSD or inventory authenticity. Existing same-name generations
  can change outside CAE; bounded rotating physical `reconcileHeads`
  verifies selected actual heads, updates changed summaries and flags
  unverified rows. It compares the physically read revision/digest to the
  planner's selected record, even after a concurrent index change.
- The experimental typed monitor now waits for complete index
  reconstruction without provider inventory/acquisition, exposes progress in the shared status contract (rebuild is an automatic wait,
  not a blocked monitor; indexed matches and locally verified observations
  are displayed separately), uses only a selected canonical record for capture wakes between inventory
  scans, and defers a matching cached revision as `verificationPending`
  unless physically verified in the scan. Contract progress separates
  materialized indexed contract metadata from positively checked current
  observations. No change to production V2 monitoring, no automatic Trash
  inference, no backend activation or profile qualification.
- Tests: bounded rebuild and restart; alternate-shard interruption; dirty
  receipt recovery; damaged derived shard and canonical payload; exact
  recovery; incremental insertion; provider/namespace isolation; warm index
  read refusing any payload access; selected record-only capture wakes.
  A synthetic 38,000-head corpus (17 additional share heads) is built in
  75 durable slices and reopened; all absent bodies remain unverified.
  Native OPFS/IDB fixture additionally recovers a dirty index across pages
  and reconciles selected CSD. Real filesystem/cloud-sync scale,
  performance under very large materialized CSDs, cross-writer changes
  without directory-name changes and automatic reconciliation of the entire
  archive (including absent provider inventory) remain qualification work.
  The provider inventory planner retains its separate 10,000-item limit;
  the 38k index fixture does not qualify whole-account inventory pagination.

## Qualification / remaining gates

- Node checks: common controller + both provider fixtures, receipt fault,
  wrong handle, pause/restart, interrupted queue acknowledgement and local
  replay; monitoring unit scope/validation, partial Apply, root change,
  pending Library baseline, independent offline disable.
- Native OPFS/IDB browser test now covers the typed monitor slot across pages,
  local receipt replay and absence of reacquisition after lost accepted
  state. The CI browser gate includes popup/panel Apply and Library baseline
  fixtures. Local Chromium binary is unavailable in this environment.
- Remaining: native CI confirmation; common production ChatGPT scheduling
  parity and typed admission for all supported artifact kinds; extend local
  drain to the remaining V2 provider/Library lanes where staging exists,
  qualify in-flight fence and residual UI; unified effective-state
  presentation and portable restoration route; qualify the new persistent
  index on real filesystem/cloud sync and external writers, full-scope
  resumable local reconciliation and provider inventory pagination,
  profile retention/compaction, safe output relocation, read-only offline
  viewer, exact base + pending revision retention, V2 migration and
  GEM-A4.15 matrix. Do not promote a package before these relevant gates.

## Profile retention review checkpoint (18 December)

The bound typed Storage Port now exposes `reviewRetention(profile)` for
development V3 only. This is a read-only review, not a compaction executor,
profile activation, or eviction authorization. It checks every scoped kind
(including canonical service artifacts), initial receipt identity, complete
ordered chains, matching payload inventory and CSD bytes/hash/identity.
It rechecks chains, payload hashes and root record membership at completion.
A scan is non-atomic; bounded to 1,000 generations / 32 MiB of canonical
payloads (read twice), plus root enumeration and receipt limits. No head
index cache, provider reads, or archive modifications. An unknown directory,
orphan payload, corrupt predecessor, changed inventory or budget overrun
blocks nomination of every generation; there is no usable partial plan.

- `full_editable`: retain every generation.
- `mirror` and `readable_ro`: retain heads, every materially distinct
  generation, all non-dialogue and local/presentation-bearing generations.
  Only a historically verified conversation with identical admitted material
  except provider observation time can be a **review candidate**. This is
  intentionally stricter than eventual current-head retention; not a claim
  that provider history or coverage may be dropped. All receipts retained.
- Verify exact local base addresses (path, variant and parent), typed
  artifact links, projection base/pending and snapshot-source references.
  Historical projection receipts and their exact snapshots also remain
  protected. An opaque semantic type, missing reference or unsealed legacy
  projection snapshot blocks candidate nomination rather than guessing.
- The trusted runtime review reads the existing manual-job and polling
  checkpoint inventory in one readonly IDB transaction, validates intent
  and staged bytes, checks matching marker/physical root and scope, and
  conservatively pins the whole accepted artifact lineage plus exact
  predecessor/ack addresses and typed staged references. Recheck the local inventory after the scan.
  An unreadable/changed checkpoint is not proof that nothing is pending.
  The direct Storage Port accepts supplemental pins only as evidence, not
  proof of a complete job inventory. Neither route observes peer browser
  installations' private IDB or qualifies external/cloud-writer exclusion.

Tests cover timestamp-only generations, different material/local edits,
scope separation, exact base/snapshot pins, active checkpoint and changed
checkpoint state, orphan/corrupt historical data, budget and concurrent
payload change; native OPFS/IDB exercises the same production modules.
No physical deletion, receipt tombstone, downgrade reconciliation or
production profile capability is enabled. Next: scalable resumable
generation/reference inventory, cross-installation pin protocol, durable
retirement proof and crash-safe compaction on copied development roots,
then copy-only V2 → V3 migration and mandatory GEM-A4.15.

## Resumable generation/reference inventory checkpoint (18 December)

The development Storage Port adds `generationInventory`,
`generationInventoryPage(run,page)` and `verifyGenerationReference`.
This is a separate, profile-independent derived inventory; it does not
replace the qualified small-scope policy review or the conversation head
index. No scheduler, provider calls, UI, production activation, deletion,
or profile readiness is changed.

- Each scope gets a checksummed manifest, sorted root record-directory
  membership and paginated generation summaries under
  `.cae/generation-index/<scope-digest>/`. Page addresses and hashes are in
  the manifest; pages have fixed, reused names in groups of 128. No transcript,
  Markdown, binary contents or rendered text are duplicated in the index.
  Counts and cursors survive interruption, including inside a long receipt
  chain. Page bytes publish before the manifest pointer; an uncommitted page
  is overwritten on retry. Explicit restart replaces evidence for that
  scope; old unreferenced page tails remain derived, never canonical data.
- Build verifies every scoped generation's identity, chain, exact CSD and
  payload inventory; each row includes full material digest with only
  provider observation time excluded, local/presentation flags, gaps and
  exact typed reference selectors. The same source projection and target
  selector predicate are used in the small retention review. Source
  evidence is then re-read in a separate bounded pass, using the same
  sorted inventory and comparing the original page rows. Only a completed
  run admits paged reads, each page checked against its manifest hash.
- Addresses include local exact base (leaf, element, variant, parent),
  typed artifact link (including unsealed/foreign addresses), snapshot
  source, and active/historical projection base/pending with exact
  snapshot selector. A verified source address is **not** a verified
  target or proof of closure. The explicit reference check reopens the
  exact source and target with scope and selector validation; a missing,
  corrupt, foreign, unsealed or mismatched target remains explicit. It
  never substitutes the current head for an unsealed target. No persistent
  whole-scope reverse-reference or peer-checkpoint join yet.
- A canonical write/repair marks its scope's active/complete manifest
  stale **before** creating a new payload or modifying an existing one.
  A no-op need not invalidate. A changed membership or chain, missing
  payload, corrupt page, or budget overflow fails closed. External writers
  are not serialized by this local guard; second-pass evidence is
  non-atomic, and a complete cached run is historical, not proof of
  current state. Page use still requires exact readback for any target.
- Bounded sizes: 50,000 root record directories, 4,096 receipts per
  artifact, 200,000 scoped generations, one million typed addresses,
  1,024 addresses / 512 KiB summary per generation, 8,192 pages with at
  most 256 rows / 4 MiB each, 256 MiB active derived page budget. One slice
  has configurable caps (up to 512 directories, 256 generations, 48 MiB
  canonical payloads; cooperative time limit up to 8 seconds). Inventory
  and manifest reads are bounded separately. Enumerating one chain, hash,
  and filesystem I/O are not hard-wall-clock cancellation; the record
  directory membership is read at start and phase boundaries. Reused page
  slots have a bounded high-water footprint, not an automatic cleanup
  protocol.
- Synthetic actual CSD fixture: 5,000 canonical generations, 46,575,000
  payload bytes, 13 excluded share records, 20 pages at a 256-row slice.
  This crosses both limits of the small review. Tests include interruption
  before page/verification manifest commit, partial-chain resume, scope,
  missing/opaque/unsealed reference, damaged page/old CSD, exact repair
  and staged orphan fence. Native Chromium OPFS tests resume in a fresh
  page and check exact local/projection references. Actual 38k native
  filesystem/cloud sync, cross-installation pins and automated whole-scope
  reference resolution/retirement remain gates.

Next checkpoint: cross-installation accepted-work pin protocol with
positive scope/ownership evidence; then scalable reverse dependency
reconciliation and crash-safe retirement proof on a disposable copy.
