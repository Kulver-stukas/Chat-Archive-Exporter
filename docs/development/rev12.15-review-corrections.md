# rev.12.15 — review corrections (development checkpoint)

Not a .72 build. This checkpoint does not activate V3 on an installed or
working Vault.

- Keep native FSA exclusive stream mode; this is a cooperative writer guard,
  not an OS-level lock or atomic compare-and-delete against external editors.
- Preserve `VAULT_BUSY` at the readable output boundary. A pending receipt
  is not an output conflict merely because the writer is occupied.
- Typed dialogue allows a loss of optional resource coverage only with
  strictly newer provider revision evidence, complete dialogue and metadata,
  unchanged observation scope and retained verified predecessor. Graph loss
  remains blocked. Incomplete coverage is recorded, not claimed complete.
- Check legacy checkpoint registration, independent portable config, seed
  and index before any writer mutation in C19. Repeat under the guard.
- New projection snapshots are content-addressed canonical artifacts of the
  exact published text, full edit map, scoped identity, target, source
  revision, renderer rule and raw/CRLF-normalized hashes. Receipts pin exact
  snapshot generations. Historical receipts without a snapshot can be
  upgraded only after exact reconstruction and digest verification. Corrupt
  or missing snapshot evidence blocks replacement. CRLF-only differences
  do not cause imports or writes; the exact physical bytes are retained
  before a subsequent rewrite. No trimming or Markdown whitespace folding.
- Node fixture supplies WebCrypto if the test host does not expose it.
  Browser runtime has no Node fallback.

Still open: renderer v1.1 visible short IDs, explicit local review and safe
relocation, two-baseline pending edit resolution, checked generation index
and terminal evidence, durable installed controller integration, common
monitoring Apply and cooldown, S/M/RV/Native Document qualification. Freeze
ambiguous output rather than guess or overwrite. No automatic relocation,
migration or working-Vault trial.
