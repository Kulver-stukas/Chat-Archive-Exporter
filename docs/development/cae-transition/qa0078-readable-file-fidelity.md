# QA-0078 supplemental field evidence · Readable file fidelity · 2026-12-31

Maintainer-provided source R_src.zip and projection O(1).zip, inspected offline. Do not publish private archives or provider identifiers. Both ZIP CRC checks pass. Source contains 98 CSD payloads and 98 receipts: 74 conversations, 11 inventory originals, 11 storage binaries, one configuration and one resource inventory. All 98 receipt payload lengths and SHA-256 match. Strict Base64 decode of all 11 storage binaries succeeds; declared lengths and SHA-256 match. All 11 projected Files entries match decoded source bytes exactly, with no unmatched source or output blob. This proves local byte fidelity, not live provider completeness or full graph validation.

| Source catalog name | MIME | Bytes | Output suffix | SHA-256 prefix |
|---|---|---:|---|---|
| duplicate(1).csv | text/csv | 13 | bin | 1461ad71 |
| download(1).svg | image/svg+xml | 3948 | bin | 43d7f873 |
| Markdown document (name redacted) | text/markdown | 152923 | bin | c4744e8b |
| noise(1).webp | image/webp | 180610 | webp | c7eb5426 |

Catalog retains correct names, MIME and lengths. Thus metadata is available in source; output extension loss is a projection issue, not missing source bytes or metadata. All six PNG/WebP files decode; noise WebP is 512x512 and byte-identical to source. No evidence of corruption; intentional fixture origin not independently verified. Prior HTML inspection found download attributes restore extensions but unnecessarily replace legal parentheses/tilde with spaces; Markdown links still target physical .bin files. HTML download success is not filesystem usability. Three of eleven physical extensions fail fidelity. Exact code path and browser/Obsidian behavior not yet audited.

## AF-88 / QA-0079 follow-up
- Audit extension selection and filename sanitization; distinguish deliberate active-content isolation from accidental fallback. Preserve original names/extensions where safe, including parentheses and tilde, with stable collision suffix and platform-safe path validation. Store full digest and mapping in projection manifest; do not change Working Vault storage or original bytes.
- Resolve MIME/name/content disagreements explicitly; CSV and Markdown must not fall back to BIN when verified. SVG/HTML originals may retain safe names only with explicit inert delivery/isolation; never execute untrusted active content in generated viewer. Document justified BIN fallback and show reason.
- Verify physical files, Markdown links, HTML downloads, offline Explorer/Obsidian usability, collision/case/reserved names, traversal, repeat and incremental reconciliation, existing projection upgrade, unexpected edits and untracked files. Use synthetic fixtures, not private source archives. Retain byte equality and existing CSP/receipt gates.
- Record byte integrity PASS and filesystem format fidelity FAIL separately; do not retroactively claim all QA-0078 cases failed. Coordinate with #77 and #85. No code change or live provider verification in this diagnostic.
