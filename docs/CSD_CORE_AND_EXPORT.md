# CSD Core & Export — rev.6 (0.2.2.16)

> **Target update — 2026-12-08.** The text below records rev.6 implementation, not the final CSD contract. [The accepted 0.2.2 roadmap](development/0.2.2-architecture-completion-roadmap.md) and #31 require a self-contained public CSD, portable standalone reader/validator, and MD/HTML/JSON renderer inputs without the private compatibility sidecar in ordinary paths (rev.11, integrated rev.12–13). Retain backward readers for accepted legacy checkpoints. Vault v2 MD remains authoritative until the separately accepted v3 migration (#26).

> **15 December 2026 · Composite artifacts.** For the current design see the [CSD artifact contract](development/csd-artifacts-and-conversation-graphs.md), [scoped observations and dependencies](specifications/csd-composite-artifacts.md) and [mandatory GEM-A4 checks](../tests/fixtures/gem-a4/README.md). These extend the target for 12.14–12.15. The historical implementation below and released wire formats remain unchanged.

**17 December 2026 — V3 extension.** [Readable Vault and local revision contract](specifications/readable-vault-v1.md) is normative for rev.12.15: only managed Markdown is editable, local versions are typed and exact-base-qualified, provider variants stay immutable, HTML/CSD mismatches are integrity failures. This does not change the existing V2/public CSD hash rules or runtime.

## Boundary and compatibility

`lib/csd-core.js` is the shared document boundary between the verified normalized provider snapshot and the export renderers. It compiles a `cae.csd-core.v1` internal document containing the existing public `cae.structured-document.v1` plus a private compatibility projection. Providers remain responsible for retrieval, stable identifiers, provenance and normalization. The compiler does not access provider APIs, the filesystem, browser tabs or Memory.

The public document retains its schema, typed Markdown leaves, exact normalized source, message and native-section anchors, resource catalog, coverage flags and selection. JSON in Tools is unchanged for the same input and metadata. Ordinary export applies the same content selection and includes verified companion-file targets where transfer was requested and succeeded. Public JSON never contains the internal compatibility sidecar or job checkpoints. No claim is made that provider API responses contain every original native document or revision.

Markdown consumes the internal document. The compatibility projection retains the old record order, legacy flags, header metadata and native-document serialization where needed for exact Markdown output. It does not store raw provider payloads. Public CSD v1 alone cannot yet reproduce every legacy Markdown byte; eliminating this projection requires a separately tested schema/rendering transition. Keep Vault v2 as Markdown plus originals, unchanged indexes, names and Writer transaction semantics. Do not rewrite existing files solely to migrate the representation. Legacy imports and already accepted jobs retain their compatible read paths.

## Download paths

- Current and selected messages: choose Markdown, JSON (CSD) or HTML in the existing content menu. The format is a browser-local preference shared across UI surfaces, frozen into the accepted job/operation. The existing category and selection checks still apply.
- Chats: choose the same format in Destination, download a ZIP. Vault destination remains Markdown regardless of the download-format preference.
- Without attachments: a single `.md`, `.csd.json` or `.html` document. With requested originals: an existing binary-safe ZIP with document, obtainable companions and report. Unavailable and extracted representations remain explicit. No new resource access methods.
- ChatGPT durable manual jobs checkpoint the internal CSD before original transfers, verify checksum on recovery, and enrich attachment sections with verified local paths, sizes and SHA-256. Checkpoints created by earlier versions are read compatibly. The existing 12 MiB normalized capture limit remains, with explicit 48 MiB CSD checkpoint/non-Markdown document limits; size failures never silently truncate content.
- Claude downloads compile the same document and render after verified resource transfers; existing browser-local batch limits and cancellation policy remain. Job-engine convergence remains rev.7.
- Tools retains its metadata-only two-member JSON/HTML ZIP, generated from one snapshot. No original resource transfer or Vault access.

## HTML renderer

One logical turn groups Prompt, collapsed Thinking (provider-supplied work logs only), and Answer. Each underlying message retains its stable anchor, source index and metadata; structured documents and resources remain separately addressable at the end. Groups consolidate presentation, not the JSON message sequence. Escapes for ASCII Markdown punctuation are removed in displayed prose and link labels, not in source Markdown, code, URLs or TeX. HTML is inert and offline, with no remote images, scripts or automatic network access. Formula source remains literal LaTeX in this revision. Locally bundled, pinned and licensed math rendering (KaTeX or equivalent, with trust disabled and no external network) is deferred; the existing Markdown parser is not a complete CommonMark implementation.

## Gates

Historical runtime hashes and functional parity fixtures remain immutable. Verify both provider CSDs, selection, checksum recovery, native section anchors, binary ZIP delivery, strict identity and read-only guards, and unchanged Markdown/Vault behavior. Authenticated UAT is still required. This revision does not implement new native Frame revisions, Library monitoring, Trash parity, PDF/DOCX or Vault schema v3.
