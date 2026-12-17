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
  There is no persisted head cache, no automatic lifecycle inference and
  no replacement of the production monitor's bounded full-payload index yet.
- Scale fixture: 38,000 synthetic scoped heads and 17 excluded share heads
  without CSD payloads, 149 bounded frames; separate fault scenarios check
  wrong handle, access denial, unknown directory, missing/corrupt bytes,
  interruption and replay without reacquisition. Native test exercises
  receipt scan and local-only replay on actual OPFS/IDB handles; mock-scale
  results do not prove real disk/cloud sync performance.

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
  presentation and portable restoration route; persistent derived head index,
  native scale and incremental invalidation/reconciliation,
  profile retention/compaction, safe output relocation, read-only offline
  viewer, exact base + pending revision retention, V2 migration and
  GEM-A4.15 matrix. Do not promote a package before these relevant gates.
