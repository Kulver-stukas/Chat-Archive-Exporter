# Chat Archive Exporter

Keep a local copy of a ChatGPT workspace as it changes. Choose a folder as your **Vault**. CAE saves conversations as Markdown alongside project instructions, source inventories, available original files, and readable snapshots of settings and scheduled tasks. You can open the files in a text editor or Obsidian even after closing ChatGPT.

[Install from the Chrome Web Store](https://chromewebstore.google.com/detail/chat-archive-exporter/jpnelmkbbgpjfnpldfecjffhidffdpjb) · [First stable release · v0.2.0.29](https://github.com/Kulver-stukas/Chat-Archive-Exporter/releases/tag/v0.2.0.29) · [Privacy](PRIVACY.md)

![Chats in the released extension, with a project selected for export](docs/screenshots/v0.2.0.29/01-workspace.png)

## What goes into the archive?

| In ChatGPT | In your local archive |
| --- | --- |
| Conversations | Regular chats, project chats, archived chats and custom GPT conversations. Markdown preserves supported code, tables, math, links, citations and user-visible Thinking summaries. Supported completed Deep Research reports, Writing Blocks and Canvas documents appear inline. |
| Projects | Descriptions, user-authored instructions, a source inventory and obtainable originals. You can select a project even when it contains no chats. Connected sources may provide only a reference. |
| Files and images | A catalog of uploaded and generated items, with their project associations where available. Select the originals you want to save. A catalog entry and a verified local copy have separate statuses. |
| Configuration | Read available account personalization and custom instructions, workspace settings, project configuration, and plugin, skill and connector references. Export individual readable Markdown documents or a configuration-only ZIP. |
| Scheduled tasks | Inspect saved task instructions, status, timezone and recurrence, including the original scheduling rule when supplied. Download the saved inventory as `_schedules.md`. |

## Choose how to save

- **For a single download**, open a signed-in ChatGPT tab and choose **Current**. Save a complete conversation or select messages and content categories. Download Markdown, or a ZIP containing the conversation, requested available originals and a report. Use **Chats** to select several conversations or projects.
- **For a persistent archive**, connect a local folder in **Settings** and save your first chats or workspace configuration to it. Each verified workspace has its own area. **Configuration** can read the saved snapshot locally or explicitly refresh it from the provider.
- **For ongoing updates**, enable monitoring for that workspace. Choose active and finishing chats or the whole workspace. Enrollment controls whether CAE maintains only saved chats, also picks up new chats, or includes existing unsaved chats. Library monitoring updates the catalog. Library originals are selected manually, and background checks for Project Sources have a separate switch.

Monitoring requires a running browser, access to the signed-in workspace and write permission for the Vault. The side panel shows job status. The optional in-page widget also shows activity when the panel is closed. Accepted work can resume when the necessary access is available.

## Explore the interface

| Files and original downloads | Saved configuration and schedules |
| --- | --- |
| [![Files view showing uploaded and generated items](docs/screenshots/v0.2.0.29/02-files.png)](docs/screenshots/v0.2.0.29/02-files.png) | [![Configuration showing a saved recurring task](docs/screenshots/v0.2.0.29/03-configuration.png)](docs/screenshots/v0.2.0.29/03-configuration.png) |
| **Selected messages and attachments** | **Workspace monitoring settings** |
| [![Current view showing selected messages and an available file](docs/screenshots/v0.2.0.29/04-current.png)](docs/screenshots/v0.2.0.29/04-current.png) | [![Settings showing monitoring scope and enrollment](docs/screenshots/v0.2.0.29/05-monitoring.png)](docs/screenshots/v0.2.0.29/05-monitoring.png) |

Screenshots show the v0.2.0.29 interface with fictional workspace data.

## Looking after a Vault

- **Verify and recover.** Workspace indexes, checksums and write receipts let CAE verify stored bytes, report conflicts and resume supported interrupted operations. Tools can check integrity, reconcile verified receipts and compare saved chats with the provider inventory.
- **Restore from local Trash.** After confirmed deletion or repeated, qualifying observations of absence, an indexed chat or Library file may move to local Trash. You can restore it or explicitly confirm permanent local removal. These actions can queue behind an active write. They affect the local archive only.
- **Migrate a v1 archive.** Keep the original folder and stop competing writers. The migration assistant refreshes accessible chat Markdown and reuses verified local originals. Legacy retirement review identifies byte-identical duplicates and retained files. It leaves the old archive in place.
- **Read the files directly.** An ordinary folder works, including an Obsidian Vault. CAE can create a root `.obsidianignore` for a compatible community plugin and preserves existing rules. Obsidian core does not apply this file by itself.

## Privacy and compatibility

CAE is an independent open-source Manifest V3 extension for Chromium browsers, including Chrome and Edge. ChatGPT is the supported provider in this release. CAE uses your existing session and the data your workspace exposes. Availability can vary with plan, permissions, retention and changes to the provider’s undocumented web endpoints. Chat downloads use Markdown, with ZIP for bundles.

Processing takes place in your browser. CAE has no developer-operated archive server, advertising or analytics. Account and project Memory are excluded. CAE does not change provider settings or delete provider content. The archive is unencrypted. Protect its folder as you would the original conversations. Native Spaces, Pages and Sites are outside this release’s scope. Plugin and connector inventories describe available references and metadata. CAE is independent of OpenAI. [Privacy policy](PRIVACY.md)

## Development roadmap

The released extension currently supports ChatGPT. A two-provider development build (ChatGPT and Claude) is being consolidated into a provider-neutral architecture; it is not yet the stable Chrome Web Store release.

| Milestone | Development goal |
| --- | --- |
| **0.2.2 — Shared Core** | Complete the two-provider extension with one capability-driven UI, capture/export and monitoring pipeline, independent workspace write coordination and a portable Common Structured Document (CSD). Keep existing Vault v2 archives compatible. |
| **0.2.3 — Portable Vault and provider expansion** | Introduce Vault Schema v3 with canonical CSD records and recoverable migration, then integrate a third provider through the established adapter contracts. |
| **Later 0.3.x — Archive & Research** | Develop independent offline archive readers, exploration and research tools on top of the portable data format. |

For developers, the architectural goal is to make provider adapters and storage implementations replaceable without rewriting common controllers. CSD should preserve supported conversation structure, source references, native document revisions and verified resource relationships, and render to Markdown, HTML or JSON without a live provider session. Both real-provider acceptance tests and provider/storage substitution tests are required before the next milestone. New capabilities remain subject to the evidence available from each provider.

[Detailed engineering roadmap](https://github.com/Kulver-stukas/Chat-Archive-Exporter/blob/dev/v0.2.2-rev9-capability-contract/docs/development/0.2.2-architecture-completion-roadmap.md) · [Writer coordination (#7)](https://github.com/Kulver-stukas/Chat-Archive-Exporter/issues/7) · [CSD & Portable Core (#31)](https://github.com/Kulver-stukas/Chat-Archive-Exporter/issues/31) · [Vault v3 (#26)](https://github.com/Kulver-stukas/Chat-Archive-Exporter/issues/26) · [Product direction](MANIFESTO.md)

## Release and development

Development uses an independent QA and provider API research workflow in a designated test browser. Standing guidance is separated from build-specific assignments; authenticated-provider evidence complements automated regression. See [QA Engineer & Provider API Researcher](docs/QA_AND_PROVIDER_RESEARCH.md).

The first non-Beta release is **v0.2.0.29**. The maintainer accepted it after field testing that included full account migration. The release records 111 of 121 native regression suites passing and identifies the ten outstanding failures. Complete Project lifecycle handling, verified legacy retirement and remaining personalization coverage are tracked separately. [Release notes and known limitations](release-notes/v0.2.0.29.md)

For an unpacked installation, use the build from the matching GitHub release. For development, run `python3 tools/run_regression.py`. [Historical engineering backlog](TODO_v0.2.md) · [Released architecture](ARCHITECTURE_v0.2.0.md) · [Vault schema](VAULT_SCHEMA_V2.md) · [Changelog](CHANGELOG.md) · [Release procedure](RELEASING.md) · [Historical README](README-history.md)
