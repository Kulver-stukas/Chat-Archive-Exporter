# Chrome Web Store listing — v0.2.0 finalization draft

Status: copy prepared 2026-12-02 against RC4 functionality; not submitted. Publish with the final verified package only after checking every claim against that build. The existing listing is retained; no new extension ID.

## Short description (manifest/listing candidate)

Archive ChatGPT chats, original files, projects and configuration in Markdown, with a local Vault and optional monitoring.

## Detailed description

Chat Archive Exporter helps you keep a local, readable archive of your ChatGPT conversations and the context around them — not just a copy of a chat transcript.

Choose an entire conversation, selected messages, multiple chats or projects. Download Markdown, export a ZIP with available original attachments, or save your archive directly to a folder you choose, including an Obsidian Vault.

WHAT YOU CAN ARCHIVE

• Conversations: questions, answers, available user-visible Thinking and work summaries, links, citations, code, tables and math.
• Supported inline documents: completed Deep Research reports, Writing Blocks and Canvas documents when their content is available.
• Projects: user-authored instructions, descriptions, source inventories and obtainable original files.
• Library and Images: file catalogs and available uploaded or generated originals.
• Configuration: saved account personalization, style preferences, project instructions, and available workspace metadata such as schedules, plugins, skill references and connectors. Read the saved snapshot in the side panel and download readable Markdown or a configuration-only ZIP.

LOCAL VAULT AND OPTIONAL MONITORING

Keep Markdown and original files in a workspace-scoped Vault. CAE maintains indexes, verifies saved data and preserves locally modified files rather than silently overwriting them. Accepted export jobs can continue with the panel closed while the browser and necessary access remain available. Optional background chat and metadata monitoring is enabled separately by the user. Review saved chat status, archive state, integrity and supported local reconciliation from the extension.

UPGRADING FROM AN EARLIER VERSION

Vault v2 separates workspace indexes and uses a reviewed migration process. CAE can reuse verified local original files and refresh previously archived conversations without redownloading every file. Unresolved records are reported; review the migration outcome before removing any legacy archive.

PRIVACY AND LIMITATIONS

The extension processes data in your browser and saves it to your chosen destination. There is no developer-operated archive server, advertising or telemetry. Account and project Memory are not collected. CAE does not change provider settings or delete provider conversations.

ChatGPT is the currently supported provider. Content, configuration fields, and original files depend on what the signed-in workspace exposes and permits. Some data may be unavailable or incomplete. This independent extension is not affiliated with OpenAI. Use it only for data you are authorized to archive and in accordance with the provider's terms and workspace rules.

## Listing release checklist (not public copy)

- Confirm the exact final manifest version, feature behavior, permission disclosures and privacy policy.
- If the verified final build includes optional legacy retirement, add: “After migration, review and explicitly retire verified legacy copies. Unresolved or unsafe-to-delete data is retained.” Do not add this statement before passing cleanup tests.
- Update screenshots for Current, Chats, Files, Configuration and Tools using non-sensitive test data; avoid advertising unfinished features.
- Keep the existing listing and extension identity. Update the Store listing text and upload the exact verified runtime ZIP through the developer dashboard; record actual submission and publication status.
- Suggested GitHub About description: Local Markdown archive of ChatGPT chats, original files, projects and configuration, with Vault v2 and optional workspace monitoring.
