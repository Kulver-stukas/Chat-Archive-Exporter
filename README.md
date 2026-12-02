# Chat Archive Exporter (CAE)

**Local archives of ChatGPT conversations, files, project context and account/workspace configuration.**

CAE is an independent, Markdown-first Chrome/Edge Manifest V3 extension. Keep your archive in a folder you choose (including an Obsidian Vault), rather than in a developer-operated cloud library. ChatGPT is currently the only supported provider.

> Development status: v0.2.0 is being finalized. This branch includes RC4 (0.2.0.21), which adds the Configuration viewer and export. The maintainer reports that the existing Chrome Web Store listing currently distributes RC3.1 (0.2.0.20). RC4 field checks passed on two accounts with a minor refresh issue; automated regression and legacy cleanup remain release gates. This is not an announcement of the final v0.2.0 release.

[Chrome Web Store](https://chromewebstore.google.com/detail/chat-archive-exporter-bet/jpnelmkbbgpjfnpldfecjffhidffdpjb) · [GitHub releases](https://github.com/Kulver-stukas/Chat-Archive-Exporter/releases) · [Privacy policy](PRIVACY.md)

## Features

| Area | What CAE archives or lets you do |
| --- | --- |
| Current conversation | Export an entire chat or selected messages/categories as Markdown, or a ZIP with requested available original attachments. |
| Chats | Browse and select regular, project, archived and custom-GPT conversations from the verified workspace; export selected chats or save them to Vault. |
| Content | Questions, answers, available user-visible Thinking/work summaries, code, tables, math, links and citations; supported completed Deep Research reports, Writing Blocks and Canvas documents inline. Availability depends on the provider response. |
| Project context | Project descriptions, user-authored instructions, source inventory and obtainable original files, including projects without conversations. |
| Files | Library/Space and Images inventory, original uploaded/generated files where accessible, and source associations. Catalog discovery and successful binary storage are reported separately. |
| Configuration (RC4) | Read saved Account, Workspace and Project configuration; inspect user-authored personalization, style and characteristics, project instructions, and available schedules, plugin/skill and connector-reference metadata. Download readable Markdown or configuration-only ZIP. |
| Vault | Plain Markdown and original files, workspace-specific v2 indexes, checksums and write receipts. Preserve locally edited files as conflicts, resume accepted jobs, review integrity, repair indexes and compare saved chats with provider inventory. |
| Monitoring | Explicit opt-in, workspace-scoped chat and metadata monitoring; initial Library inventory and original-file downloads are user-initiated. Monitor status in Popup, Side Panel or optional in-page widget. |
| Reconciliation | Distinguish provider archive status from local Saved status; review confirmed deleted chats and move their local copies to Trash. No provider-side deletion. |

## Getting started

1. Install from the existing Store listing, or download and unpack the intended release from GitHub and use Load unpacked in your browser's Extensions page. Do not use development source as a release build.
2. Open the intended signed-in ChatGPT workspace. In the extension, use Current for a chat, Chats for batch selection, and Files for the Library/Images catalog and original downloads.
3. Choose Download for a portable Markdown or ZIP, or select an existing folder as your Vault and grant the requested filesystem access. Keep the same folder and extension installation when updating.
4. If upgrading a v1 Vault, review the workspace-scoped migration. Stop other writers as instructed. CAE refreshes previously archived Markdown where accessible and reuses verified local originals where possible; unresolved or unindexed files remain in v1. Do not delete the old archive before reviewing the verified result. RC4 does not delete legacy data.
5. Enable optional monitoring separately for the workspace. Browser permission, provider availability and local write state are distinct; inspect Activity or Tools for diagnostics.
6. In RC4, open Configuration to inspect saved settings or export the corresponding Markdown/ZIP. Reload saved snapshot is a local read; Refresh from provider is an explicit capture job.

Accepted jobs can continue while the panel is closed when the browser is running and the necessary workspace/tab and permissions remain available. An interrupted operation may require explicit retry or reconnect.

## Scope, privacy and limitations

- The extension uses the existing signed-in session and undocumented ChatGPT web endpoints. It does not bypass service or workspace access restrictions. Endpoint changes, plan, permissions, retention, size limits and partial responses can affect completeness.
- Account and project **Memory are excluded**. Configuration and source inventories are not a provider restore tool. Connector references are not a guarantee that connected external files can be downloaded. Installed plugin/skill metadata is not a backup of every executable skill package.
- No developer-operated archive backend, analytics or advertising. Processing and selected local storage occur in the browser. Files are not encrypted by CAE; protect your chosen destination. See [Privacy Policy](PRIVACY.md).
- The supported conversation format is Markdown; ZIP is a container for Markdown, available originals and reports. Additional providers and manual JSON/HTML/PDF/DOCX formats are planned, not supported features.
- A local verified copy does not prove provider completeness or current availability. Avoid concurrent incompatible legacy writers on a shared Vault. Review conflicts and unresolved records before any cleanup.

CAE is not affiliated with OpenAI. Use it only where you are authorized to archive the data and where provider terms and workspace policies permit it.

## Development and releases

- [Current roadmap and release gates](TODO_v0.2.md)
- [Architecture](ARCHITECTURE_v0.2.0.md) and [Vault Schema v2](VAULT_SCHEMA_V2.md)
- [RC4 notes](release-notes/v0.2.0.21.md), [Changelog](CHANGELOG.md) and [Release procedure](RELEASING.md)
- [Historical README](README-history.md) (historical descriptions, not current feature claims)

Run native regression with `python3 tools/run_regression.py` and consult the release procedure for packaging and browser acceptance. RC4 Actions run 46761653928 recorded 78 passing and 25 failing suites, zero timeouts. The final release is gated on resolving failures and verifying the unified milestone.
