# rev.7.1 test report

Executed in the available JavaScript engine against the fetched production storage, resource, hash and Vault modules with synthetic directory/file handles and independent writer contexts.

- 44 assertions passed in tests/common-vault-writer.test.js. Covered disjoint stale index snapshots across workspaces; stale same-key rejection before writing; stale workspace chat index merges; same-size intentional chat edit protection; explicitly required guards; two independent profiles sharing a persisted installation ID; cross-scope guard rejection; committed text/control receipts; failure after payload write but before index commit; before/after index hash evidence; corrupted readback refusal; binary source stage-before-close, interrupted pending source recovery and abort; loss of writer claim; explicit abandoned-claim review; simultaneous claim acquisition; unexpected index change immediately before close with foreign record retained; scoped journal export.
- All six existing rev.5 integrity scenarios passed.
- All 32 rev.6 dry-run assertions passed.
- 12 static UI/entrypoint wiring checks passed; 15 relevant JS files parsed in that pass, plus the changed Vault and new writer fixture parsed and executed separately.
- Manifest version 0.2.0.9; permissions and host permissions match rev.6.

No real Vault was touched; no private field data committed. Full Node regression and actual authenticated Chrome/Edge tests were not executed. Local GitHub clone is blocked by DNS; the connected repository tool exposes source but not a local checkout. The synthetic filesystem has coherent directory visibility and deterministic writable swaps, so these results do not establish real cross-profile filesystem exclusivity, timing, crash durability or performance. The ZIP from the commit is not installed/verified in Chromium. General recovery and executable Schema v2 migration are deferred.
