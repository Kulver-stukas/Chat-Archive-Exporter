# Common Structured Document (CSD), v1 foundation
Baseline: CAE 0.2.2.6 rev.4.1 Beta-tested, commit `1f58fb956626cacea834e50062d7cafba95ed523`. Related #25.

## Decision

CSD is the provider-neutral internal document model, not another provider API and not a replacement Vault schema. It is a JSON-serializable semantic tree with document-local addresses, inspired by HTML sections, IDs, anchors and links. No raw provider JSON, executable HTML, remote script, session locator, or account/project Memory is added to the model. Markdown remains the default archive projection during compatibility migration. A separate user-facing JSON export will be a versioned, selected, portable projection.

The provider decoders should preserve verified native document identity and observed body snapshots **before** compatibility Markdown serialization. The common builder (`lib/structured-document.js`) consumes normalized records and the existing validated selection, not raw provider responses. The old renderer and Vault writer remain unchanged. A Markdown leaf is a transition representation: it must be parsed once into a typed AST in the next step; it is not sanitized HTML. Inline ordinary links, citations, math, images and tables are not yet fully structured. Never infer native document identity from a Markdown heading or a fenced example.

## Addressing

- `messages[]`: ordered message nodes with stable message IDs and HTML-compatible local anchor IDs; user, assistant or exposed thinking roles.
- `children[]`: ordered semantic elements. This checkpoint supports Markdown leaves and links with a relationship. Later add paragraph/heading/list/table/code/math/citation/image/link nodes and a generic unsupported-source node without losing original source.
- `sections[]`: addressable native-document observations and attachment records. A link in a message has an internal fragment (`#document-…` or `#resource-…`). Renderers may display the section inline with the link or in appendices; the link must resolve and the document must not be lost.
- Native documents have kind, logical provider document ID when observed, owner message, observation ID, source format and full captured text. Each captured observation has a distinct anchor. Do not equate observation IDs with verified provider revision numbers, or claim revisions not captured. ChatGPT Canvas currently retains the final acknowledged revision per turn, not every intermediate edit. Claude Artifacts retain successful unambiguous operations represented in the existing parser.
- Attachment records have occurrence identity, resource/file ID when known, expected MIME/size, representation and status. A staged transfer can supply a relative companion path, byte count and SHA-256. The existing transfer layer remains responsible for identity, scope and actual-byte verification. Missing/failed files still have a section but no invented target. Same name is not evidence of identical bytes or revision. Extracted text is not an original. A document may link to a safe external source, but never invent one. Ordinary citations must preserve their exact destination and occurrence in the next AST stage.
- HTML/PDF/DOCX renderers must use these addresses to create valid bookmarks/links or show a textual target where reader support is unavailable. An embedded image is not proof of an archived original. Active artifacts are preserved as inert source or text, never executed.
- Current attachment results may omit explicit representation (legacy ChatGPT transport); CSD marks it unknown rather than falsely asserting original. Raw source Markdown may contain user-authored URLs or provider markers; do not treat a Markdown leaf as a trusted URL or HTML. Future renderers must resolve sandbox references via scoped attachment evidence and strip unsafe/transient targets, not guess.
- Export selection is applied at CSD construction with `ChatArchiveExportSelection.validate`. Unselected message bodies, native documents and resource entries are excluded. Scope verification and resource reads happen outside this pure module.

## Compatibility and integration sequence

1. Add CSD contract, producer fields and fixtures. Existing Markdown bytes, UI and download behavior stay unchanged. No release number allocated to this isolated branch; do not publish it as a new Beta.
2. Parse Markdown leaves into the shared typed AST; keep raw leaf only for evidence/fallback. Promote native links/citation positions/media from provider normalization where known. Capture resource representations rather than lossy copies. Ensure selected native document references and images resolve without private locators.
3. Implement standalone HTML and public JSON from CSD; check offline opening, security, attachments and partial capture.
4. Add PDF and DOCX renderers; wire common Current UI/durable package delivery, preserving binary bytes. Then migrate the Markdown renderer using byte-parity fixtures before making CSD the sole common input. No Vault schema change unless separately approved.

## Limits

The initial foundation is not a replacement renderer. No new user-visible format, full AST, external media downloads, or expansion of native-document coverage beyond existing verified decoders. The baseline 133/133 test claim is for the baseline commit, not this branch. Full regression and authenticated Chrome/Edge UAT required before a tested integration build.
