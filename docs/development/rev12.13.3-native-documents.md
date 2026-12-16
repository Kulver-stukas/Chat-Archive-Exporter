# rev.12.13.3 — Native Documents (.70)

Design checkpoint, 2026-12-17. Implements the split requested by the maintainer: provider-specific knowledge about document types belongs to the declarative contract; acquiring an occurrence, representation or original belongs to the adapter. The latter may be a stub. Existing native type evidence is not proof of type exhaustiveness, byte recovery or complete version history.

| Provider | Known type | Current selected-path identity/representation | Original acquisition |
|---|---|---|---|
| ChatGPT | Writing block | Existing inline decoder, observed text | not implemented |
| ChatGPT | Canvas | Acknowledged create/edit and observed/reconstructed text; metadata-only when body cannot be proved | not implemented |
| ChatGPT | Deep Research report | Completed report observation and body when present, otherwise metadata-only when identity observed | not implemented |
| Claude | Artifact | Previous successful inline create/rewrite/update decoder; RES-0006A paired successful publish/edit yields exact identity and opaque revision, metadata-only | not implemented |
| Future providers/types | Evidence-based declaration can precede adapter | No inferred runtime support | not implemented / unknown |

RES-0006A exact-version source retrieval/reconstruction remains open: viewer-current bytes and local file paths are not publication-version evidence. New code preserves source identity, version and selected-path occurrence, uses existing observation/CSD/selection pipeline and does not add UI controls, provider-owned DOM manipulation, new legacy storage flow, or network endpoint. Provider dialogue normalization stamps advance because archived semantics changed; no automatic forced overwrite or migration. Old CSD evidence is preserved. Future native original acquisition must be admitted via a scoped provider operation and verified representation/placement proof.

Qualification: QA-0037 targeted plus existing CI and residual release obligations in QA-0036. Continue large milestone progression (12.14 storage contract, 12.15 Vault v3) subject to regression/security gates, not exhaustive manual native-dialog automation.
