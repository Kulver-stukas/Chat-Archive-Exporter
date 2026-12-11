# Chat Archive Exporter

Keep a local copy of a ChatGPT workspace as it changes. Choose a folder as your **Vault**. CAE saves conversations as Markdown alongside project instructions, source inventories, available original files, and readable snapshots of settings and scheduled tasks. You can open the files in a text editor or Obsidian even after closing ChatGPT.

[Install from the Chrome Web Store](https://chromewebstore.google.com/detail/chat-archive-exporter/jpnelmkbbgpjfnpldfecjffhidffdpjb) · [First stable GitHub release · v0.2.0.29](https://github.com/Kulver-stukas/Chat-Archive-Exporter/releases/tag/v0.2.0.29) · [Privacy](PRIVACY.md)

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

The published extension supports **ChatGPT only**. Development is focused on a modular archive core, with provider-specific adapters separated from the common capture, export, storage, monitoring and UI services. Claude is a development adapter; Gemini and Grok are research/integration candidates, not current public support.

| Milestone | Development goal |
| --- | --- |
| **Shared Core — rev.13–15** | Finish common automatic monitoring and lifecycle, common UI and service controllers, portable Common Structured Document (CSD), independent workspace writer and substitutable Storage Port; validate the architecture and preserve existing ChatGPT behavior. |
| **Next ChatGPT-only production release — target 0.2.3** | Complete Vault Schema v3 with canonical CSD records, verified originals, recoverable v2 migration and offline reading. Release only ChatGPT, retaining its established features including opt-in background monitoring. |
| **Multi-provider production release — target 0.3.0** | Release ChatGPT, Claude, Gemini and Grok together, only after every additional provider demonstrates the required minimum on real accounts. |
| **Later — Archive & Research** | Independent offline archive readers, exploration and research tools using the portable archive. |

The minimum for each additional provider includes verified account identity, reliable capture of current conversation prompts and responses (including substantive native documents), a Library inventory with actual generated image and standard document originals, explicit user personalization, **automatic opt-in background chat monitoring**, and safe archival through CSD and Vault v3. Full parity in optional provider-specific features is not required; incomplete or untested mandatory capabilities block the multi-provider release. Account/project Memory and inferred personal profiles remain excluded.

Development and public packages share the same core, but the next Store package will register only ChatGPT and request only its required provider permissions. Experimental adapters may be tested in development independently. No dates or final version numbers are promised. Neither a valid adapter contract nor a passing isolated test alone qualifies a provider for release.

[detailed engineering roadmap](https://github.com/Kulver-stukas/Chat-Archive-Exporter/blob/dev/v0.2.2-rev9-capability-contract/docs/development/0.2.2-architecture-completion-roadmap.md) · [mandatory provider qualification](https://github.com/Kulver-stukas/Chat-Archive-Exporter/blob/dev/v0.2.2-rev9-capability-contract/docs/development/multi-provider-release-qualification.md) · [Writer coordination (#7)](https://github.com/Kulver-stukas/Chat-Archive-Exporter/issues/7) · [CSD & Portable Core (#31)](https://github.com/Kulver-stukas/Chat-Archive-Exporter/issues/31) · [Vault v3 (#26)](https://github.com/Kulver-stukas/Chat-Archive-Exporter/issues/26) · [Product direction](MANIFESTO.md)

## Release and development

Development uses an independent QA and provider API research workflow in a designated test browser. Standing guidance is separated from build-specific assignments; authenticated-provider evidence complements automated regression. See [QA Engineer & Provider API Researcher](docs/QA_AND_PROVIDER_RESEARCH.md).

**Chrome Web Store:** 0.2.1 rev.2 (0.2.1.2), the last ChatGPT-only legacy production build, confirmed by the maintainer. **GitHub:** v0.2.0.29, the separate stable developer reference and first non-Beta GitHub release. After rev.12 is accepted, a new GitHub-only developer release may be published; it will not be submitted to the Store. The release notes and screenshots describe v0.2.0.29, not the exact Store artifact. The maintainer accepted it after field testing that included full account migration. The release records 111 of 121 native regression suites passing and identifies the ten outstanding failures. Complete Project lifecycle handling, verified legacy retirement and remaining personalization coverage are tracked separately. [Release notes and known limitations](release-notes/v0.2.0.29.md)

For an unpacked installation, use the build from the matching GitHub release. For development, run `python3 tools/run_regression.py`. [Historical engineering backlog](TODO_v0.2.md) · [Released architecture](ARCHITECTURE_v0.2.0.md) · [Vault schema](VAULT_SCHEMA_V2.md) · [Changelog](CHANGELOG.md) · [Release procedure](RELEASING.md) · [Historical README](README-history.md)
