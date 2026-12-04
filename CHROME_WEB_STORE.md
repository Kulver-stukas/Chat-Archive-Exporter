# Chrome Web Store listing — v0.2.0 finalization

Status: 0.2.0.29 first stable release listing copy (maintainer acceptance 2026-12-04), for the existing extension listing under the name **Chat Archive Exporter**. Keep the existing extension ID and numeric manifest version. Actual Store submission and approval have not been verified; the accepted runtime package remains unchanged.

## Short description

Keep ChatGPT chats, files and settings in a local, portable Vault with opt-in background archiving.

## Detailed description

Chat Archive Exporter (CAE) is an independent, open-source extension designed to build and maintain a persistent local archive of your AI conversations, files, projects, and settings.

Unlike conventional chat exporters, CAE is designed for continuous archive maintenance, not just occasional downloads of individual conversations.

BACKGROUND ARCHIVING

Choose a local directory as your Vault, create your initial archive, and enable optional background monitoring.

CAE can keep track of new and updated conversations, refresh project and workspace configuration, and monitor changes to your file library according to your selected settings. Choose active conversations or the whole workspace, and whether to enroll only saved conversations, saved and newly created conversations, or all existing and new conversations within that scope. Initial Library inventory and original-file downloads remain under your control.

The archive can be maintained while you work in ChatGPT, without repeatedly exporting your conversations manually. Background operations require a running browser, an accessible signed-in workspace, and the necessary Vault permissions.

MORE THAN CONVERSATIONS

CAE archives several categories of information:

• Conversations: regular, project, archived, and custom GPT conversations, including available user-visible Thinking, citations, links, mathematical notation, and code.
• Documents: supported Deep Research reports, Writing Blocks, and Canvas content where available.
• Projects: descriptions, custom instructions, source inventories, and accessible original files.
• File libraries: inventories of uploaded and generated files and images, with selected originals stored locally.
• Personalization and configuration: available account preferences, custom instructions, style settings, project configuration, schedules, plugin and skill references, and connected-source metadata. A dedicated read-only Schedules view shows saved task instructions and recurrence rules, with Markdown export.

YOUR ARCHIVE, YOUR FILES

The Vault stores conversations and readable configuration documents in Markdown, alongside available original files and structured metadata.

Vault v2 organizes data by verified workspace and uses scoped indexes, checksums, and recoverable write operations to support incremental archival, integrity verification, and migration from earlier versions.

Your archived files remain accessible independently of the extension and your ChatGPT account.

MANUAL EXPORT AND ARCHIVE MANAGEMENT

Export a complete conversation, selected messages, multiple chats, available original attachments, or saved configuration as Markdown or ZIP.

The side panel provides access to conversations, file inventories, saved configuration, activity logs, and Vault maintenance tools. Confirmed local Trash deletion and restoration can be queued while the Vault writer is occupied.

DESIGNED FOR EXTERNAL TOOLS

CAE uses open, locally accessible file formats rather than a proprietary cloud library.

You can already browse and read archived Markdown files with external applications such as Obsidian.

Future development is planned to expand this capability through documented archive interfaces and dedicated integrations for searching, organizing, analyzing, and working with archived conversations and related materials using external tools.

These dedicated integrations are planned features, not part of the current version.

PRIVACY AND CONTROL

Data is processed in your browser and stored in your chosen local destination. CAE has no developer-operated archive server, advertising, or analytics service.

Background monitoring is optional. Account and project Memory are excluded from the archive. CAE does not modify provider settings or delete conversations on the provider's servers.

CURRENT SCOPE AND LIMITATIONS

ChatGPT is currently the only supported provider. Additional AI providers are planned.

CAE uses undocumented ChatGPT web endpoints. Availability and completeness depend on your account, workspace permissions, provider capabilities, and changes to those endpoints. Native Spaces, Pages, and Sites are outside the current archive scope.

Use CAE only where you are authorized to archive the data and in accordance with applicable service terms and workspace policies. The official ChatGPT account data export remains an alternative.

Chat Archive Exporter is not affiliated with, endorsed by, or maintained by OpenAI.

Source code, documentation, and issue tracking are available on GitHub.

## Publisher checklist (not public copy)

- Retain the current listing and extension ID; remove BETA from the display name, matching the manifest. Verify the submitted numeric manifest version against the exact tested package.
- Use current non-sensitive screenshots: Current, Chats, Files, Configuration, Activity and Tools.
- Do not advertise automatic archival of every original file, complete provider access, native Obsidian integration, or unfinished destructive cleanup.
- GitHub About: Persistent local archive of AI conversations, file libraries and settings, with opt-in background monitoring and a portable Markdown Vault.
