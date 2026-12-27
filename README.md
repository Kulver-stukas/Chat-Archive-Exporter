# Chat Archive Exporter (CAE)

> **Development · 27 December 2026 · .88 · C1 · I-88 · panel recovery · QA-0061A.** [Current status](docs/development/cae-transition/STATUS.md) · [Roadmap](docs/development/0.2.2-architecture-completion-roadmap.md) · [TODO](TODO_v0.2.md) · [Disposition register](docs/development/cae-transition/dispositions.csv) · [Version history](docs/development/cae-transition/HISTORY.md). The .88 reference is 79b98a6. See [QA-0060B](docs/development/cae-transition/QA-0060B.md) for G-88. Keep [QA-0060A](docs/development/cae-transition/QA-0060A.md) on its original installations. Older checkpoints below describe their own releases.

I-88 checks the saved Working v3 folder on verified startup and focus, including with sections collapsed. See [QA-0061A](docs/development/cae-transition/QA-0061A.md). H-88 added **Check v3 access** in Current and Chats. See [QA-0061](docs/development/cae-transition/QA-0061.md) for controlled comparisons.

In Working Vault v3 save the path first. Use **Review saved uploads** in Current or **Review selected chats’ uploads** in Chats. Check the files you want, choose **Fetch selected originals** and review the result in Monitor. The queue checks Current file choices and chat restrictions. A path save alone downloads no originals.

Test ZIPs show the build in `version_name`, e.g. `0.2.2 rev.12.25 — I-88`. Use `python3 tools/package_extension.py test.zip` for the current build. A custom `--build-label` must match the numeric revision and the actual source snapshot. Pass the same label to `tools/verify_package.py`. Store packaging retains the source version name.

**Persistent local archive of ChatGPT conversations, file libraries, projects and settings, with opt-in background monitoring.**

CAE is an independent, Markdown-first Chrome/Edge Manifest V3 extension. Keep your archive in a folder you choose (including an Obsidian Vault), rather than in a developer-operated cloud library. The published extension supports ChatGPT. This development branch includes Claude for engineering and QA; Gemini and Grok research prototypes are not public support claims.

> **Development checkpoint 0.2.2.74 / rev.12.15.2.** [QA-0041](docs/development/QA-0041-Shared-Commands.md) covers scoped commands and monitoring fixes. Vault v3 tests use isolated copies. Existing users retain v2 until verified migration and explicit activation. The [delivery plan](docs/development/vault-v3-and-multi-provider-plan.md) targets ChatGPT and Claude with Vault v3 and Readable Vault in 0.2.3, Gemini and Grok in 0.3.0, broader chat and upload export in 0.3.1 and Editable Vault in 0.3.2. See [qualification requirements](docs/development/multi-provider-release-qualification.md). Store 0.2.1.2 and GitHub v0.2.0.29 remain separate release references.

> Historical development checkpoint **0.2.3 rev.4 (0.2.2.12)**: a shared Current Conversation controller for ChatGPT and Claude, independent of archive monitoring; read-only in-progress Claude messages; separate Current and monitor activity subscriptions. Passive Claude completion-request events trigger fresh verification. Adds the `webRequest` permission without expanding hosts. Archive settlement/backoff protections remain; native Frame artifacts/canvas and automatic Claude deletion/restoration are deferred. See [candidate notes](release-notes/v0.2.2.12.md). The historical GitHub release reference is 0.2.0.29.

> **v0.2.0 rev.7.3 (0.2.0.29)** adds durable queued Trash actions, optional detailed writer-claim diagnostics, guarded receipt reconciliation, shorter guarded monitoring batches and a read-only Scheduled tasks view with Markdown export. The non-BETA display name and existing permissions are retained. Designated the first non-Beta release on 2026-12-04 after maintainer acceptance, including full account migration. Known limitations: native regression 111/121; verified legacy retirement and full Project lifecycle remain open. See [release notes](release-notes/v0.2.0.29.md).

[Chrome Web Store](https://chromewebstore.google.com/detail/chat-archive-exporter-bet/jpnelmkbbgpjfnpldfecjffhidffdpjb) · [GitHub releases](https://github.com/Kulver-stukas/Chat-Archive-Exporter/releases) · [Privacy policy](PRIVACY.md)

## Features

| Area | What CAE archives or lets you do |
| --- | --- |
| Current conversation | Export an entire chat or selected messages/categories as Markdown, or a ZIP with requested available original attachments. |
| Chats | Browse and select regular, project, archived and custom-GPT conversations from the verified workspace; export selected chats or save them to Vault. |
| Content | Questions, answers, available user-visible Thinking/work summaries, code, tables, math, links and citations; supported completed Deep Research reports, Writing Blocks and Canvas documents inline. Availability depends on the provider response. |
| Project context | Project descriptions, user-authored instructions, source inventory and obtainable original files, including projects without conversations. |
| Files | Library/Space and Images inventory, original uploaded/generated files where accessible, and source associations. Catalog discovery and successful binary storage are reported separately. |
| Configuration | Read saved Account, Workspace, Project and Scheduled tasks configuration; inspect user-authored personalization, style and characteristics, project instructions, and full saved task instructions and recurrence rules, plugin/skill and connector-reference metadata. Download readable Markdown or configuration-only ZIP. |
| Vault | Plain Markdown and original files, workspace-specific v2 indexes, checksums and write receipts. Verify stored bytes, report conflicts according to resource policy, resume accepted jobs, review integrity, repair indexes and compare saved chats with provider inventory. |
| Monitoring | Explicit opt-in, workspace-scoped chat and metadata monitoring. Scope selects active/finishing or all workspace conversations; Enrollment selects saved only, saved + new, or all existing and new conversations within that scope. Project Source downloads remain separately enabled; Library original-file downloads are user-initiated. Monitor in Side Panel or the optional in-page widget; Popup is a compact manual-export launcher. |
| Reconciliation | Distinguish provider archive status from local Saved status. With either chat monitoring scope or complete Library monitoring enabled, reconcile the corresponding indexed local copies after three successful absence observations (explicit provider deletion may move a chat sooner). Foreground chat checks may use three spaced direct unavailability observations after a recent complete catalog absence; partial lists and DOM changes alone never move data. Restore from Trash locally or on provider reappearance. Explicitly confirmed selective permanent local Trash deletion and local restoration use durable queued jobs, including while the Writer is occupied. No provider-side deletion. |

## Getting started

1. Install from the existing Store listing, or download and unpack the intended release from GitHub and use Load unpacked in your browser's Extensions page. Do not use development source as a release build.
2. Open the intended signed-in ChatGPT workspace. In the extension, use Current for a chat, Chats for batch selection, and Files for the Library/Images catalog and original downloads.
3. Choose Download for a portable Markdown or ZIP, or select an existing folder as your Vault and grant the requested filesystem access. Keep the same folder and extension installation when updating.
4. If upgrading a v1 Vault, review the workspace-scoped migration. Stop other writers as instructed. CAE refreshes previously archived Markdown where accessible and reuses verified local originals where possible; unresolved or unindexed files remain in v1. Do not delete the old archive before reviewing the verified result. CAE does not delete legacy data automatically.
5. Enable optional monitoring separately for the workspace. Browser permission, provider availability and local write state are distinct; inspect Monitor or Tools for diagnostics.
6. Open Configuration to inspect saved settings or export the corresponding Markdown/ZIP. Reload saved snapshot is a local read; Refresh from provider is an explicit capture job. Schedules displays the saved inventory and exact recurrence rules, not calculated next execution times or live editing controls. `_schedules.md` is derived on configuration capture and included in configuration-only ZIPs.

Accepted jobs can continue while the panel is closed when the browser is running and the necessary workspace/tab and permissions remain available. CAE can resume a verified interrupted resource move on the next matching operation and repair a verified interrupted metadata update when that metadata is accessed for writing. Other interruptions may require explicit retry or reconnect.

## External tools and the Vault

CAE is an archive maintainer first, and an on-demand exporter second. Its Markdown and original files can already be opened independently in Obsidian and other local tools. Future releases will document archive interfaces and develop dedicated external-tool integrations; those integrations are not available in the current version.

RC5 creates an optional root `.obsidianignore` on the next guarded workspace initialization if the file is absent. This gitignore-style file excludes CAE's internal .cae directories and legacy control paths; it does not hide conversation Markdown, original attachments or project configuration. Obsidian core does not automatically consume it; a compatible community plugin (such as Ignore or Advanced Exclude) can use it. Existing rules, even an empty file, are preserved. CAE does not install a plugin or alter .obsidian settings.

Tools → Legacy retirement review compares physical legacy files to indexed, byte-identical v2 counterparts, reports candidate duplicate bytes and retained files, and exports a read-only JSON review. It never deletes legacy files; byte equivalence is not permission to remove them.

## Scope, privacy and limitations

- The extension uses the existing signed-in session and undocumented ChatGPT web endpoints. It does not bypass service or workspace access restrictions. Endpoint changes, plan, permissions, retention, size limits and partial responses can affect completeness.
- Account and project **Memory are excluded**. Configuration and source inventories are not a provider restore tool. Connector references are not a guarantee that connected external files can be downloaded. Installed plugin/skill metadata is not a backup of every executable skill package.
- No developer-operated archive backend, analytics or advertising. Processing and selected local storage occur in the browser. Files are not encrypted by CAE; protect your chosen destination. See [Privacy Policy](PRIVACY.md).
- The supported conversation format is Markdown; ZIP is a container for Markdown, available originals and reports. The public-release scope is ChatGPT; experimental adapters and development-only JSON/HTML export do not establish public support. PDF/DOCX remain optional future renderers.
- A local verified copy does not prove provider completeness or current availability. Avoid concurrent incompatible legacy writers on a shared Vault. Review conflicts and unresolved records before any cleanup.

CAE is not affiliated with OpenAI. Use it only where you are authorized to archive the data and where provider terms and workspace policies permit it.

## Development and releases

- [Vault v3, migration and Chrome Web Store plan](docs/development/vault-v3-and-multi-provider-plan.md), [architecture roadmap](docs/development/0.2.2-architecture-completion-roadmap.md), [provider qualification](docs/development/multi-provider-release-qualification.md) and [engineering backlog](TODO_v0.2.md)
- [Architecture](ARCHITECTURE_v0.2.0.md) and [Vault Schema v2](VAULT_SCHEMA_V2.md)
- [RC4 notes](release-notes/v0.2.0.21.md), [Changelog](CHANGELOG.md) and [Release procedure](RELEASING.md)
- [Historical README](README-history.md) (historical descriptions, not current feature claims)

Run native regression with `python3 tools/run_regression.py` and consult the release procedure for packaging and browser acceptance. RC4 Actions run 46761653928 recorded 78 passing and 25 failing suites, zero timeouts. This is historical RC4 evidence. Future production releases require the current architecture and product gates, exact-candidate regression and authenticated UAT.
