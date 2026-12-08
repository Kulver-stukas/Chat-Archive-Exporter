# Common Structured Document (CSD) v1 — experimental contract

> **Status update — 2026-12-08.** This is the historical rev.5 experimental contract. See [rev.6 CSD Core](CSD_CORE_AND_EXPORT.md), then the accepted [0.2.2 completion roadmap](development/0.2.2-architecture-completion-roadmap.md) and #31 for target semantics. Complete portable CSD before v3; do not mistake the preview schema/sidecar for the final independent renderer contract.

CAE 0.2.2 rev.5 (0.2.2.7), based on the maintainer-accepted 0.2.2.6 (`1f58fb956626cacea834e50062d7cafba95ed523`). Related: #5, #21, #24, #25.

## Boundaries

Provider API payload → provider normalization (including native document observations) → provider-neutral CSD → JSON serialization or standalone HTML. CSD is an addressable, JSON-serializable semantic tree, not a raw API dump or an HTML DOM. The legacy Markdown and Vault paths still use their accepted normalized data and renderers; no change to Vault schema v2, Writer, monitoring, permissions, or ordinary exports. A future canonical CSD Vault format, shared Core, Archive Editor and external integrations require independent design, migration and compatibility decisions.

## Contract

- `schema: cae.structured-document.v1`, provider/workspace/conversation/branch identity, title, dates, source, optional project metadata, explicit selection, completeness, capture policy and warnings.
- Ordered `messages`: stable local anchors, source message identity, role, block type, available timing/model and ordered children. Provider-supplied work logs are not a claim to reconstruct hidden reasoning. Ordinary Markdown leaves retain exact normalized source in `text` and conservative typed `blocks` (heading, paragraph, list, table, quote, rule, code, math; simple inline text, links, strong, code and math).
- Addressable `sections`: native Writing Block, Canvas, Deep Research or Claude Artifact observations; attachment occurrences, conversation resource catalog entries and external media. Internal links point to stable local IDs. Separate logical document ID from observed revision identity; do not promise unobserved history. Existing resolver scope and unsupported resource warnings remain.
- Attachment records distinguish metadata from original or extracted representations. A companion target requires verified matching transfer evidence, safe relative path, SHA-256 and byte count. Unavailable targets are not fabricated. Sandbox links resolve against a unique scoped attachment; otherwise mark unresolved. No raw provider response, credentials, executable artifact markup or account/project Memory retrieval.

## Developer preview

Tools → Developer mode → Download CSD + HTML (ZIP), in Popup or Side Panel for a verified active ChatGPT or Claude conversation only. Captures the entire available active branch independently of ordinary export preferences; both files are generated from the same CSD instance. No Vault required, no changes to archive state, no additional file retrieval or remote HTML rendering. `resourceCapture: metadata_only`, file records use `not_requested`; original bytes are deliberately absent. Unverified provider coverage is null, not complete. Archive contains personal chat content; do not treat it as a redacted diagnostic report. Scope is checked before and after reading and before download. Bounded source and package size; no truncation on limit failure.

`conversation.html` contains inline CSS, internal navigation, native document sections, resource status and expandable normalized Markdown. All provider strings are escaped; no scripts, embedded remote images, external fonts or automatic requests. Public links require user navigation. Source Markdown may contain user-provided private URLs; do not share without review. This preview uses a limited parser, not full CommonMark/GFM; complex inline/nested formatting and math are not yet faithfully typeset. Unknown formatting remains visible in the preserved source. Rendered parity is not evidence of completeness against all possible provider data.

## Next steps

Authenticated comparison on both providers; improve position-specific citations, structured tables/lists/math and native resource coverage using verified fixtures. Later add original-containing packages and production HTML/JSON, then PDF/DOCX and a parity-verified CSD-based Markdown projection. Only then evaluate optional CSD persistence and independent readers/editors. Keep metadata and unsupported resource states explicit. Do not activate Claude background monitoring before manual acceptance and separate lifecycle/safety gates.
