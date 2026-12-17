# rev.12.15 — background Storage Contract and monitoring unit checkpoint

17 December 2026. Development only; not a .72 release or external QA handoff.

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
  parity and typed admission for all supported artifact kinds; shared bounded
  local-only drain on stop/reconfiguration; unified effective-state
  presentation and portable restoration route; root-scale head index,
  profile retention/compaction, safe output relocation, read-only offline
  viewer, exact base + pending revision retention, V2 migration and
  GEM-A4.15 matrix. Do not promote a package before these relevant gates.
