# Chat Archive — Product Manifesto

> **Engineering sequence update — 2026-12-11.** The product direction remains a draft. The accepted [detailed engineering roadmap](https://github.com/Kulver-stukas/Chat-Archive-Exporter/blob/dev/v0.2.2-rev9-capability-contract/docs/development/0.2.2-architecture-completion-roadmap.md) and [mandatory provider qualification](https://github.com/Kulver-stukas/Chat-Archive-Exporter/blob/dev/v0.2.2-rev9-capability-contract/docs/development/multi-provider-release-qualification.md) supersede the former two-provider/third-provider release sequence. Finish the modular architecture, CSD and Vault v3 for a ChatGPT-only production release first; then qualify Claude, Gemini and Grok together, including automatic background monitoring, before public multi-provider support. No implementation dates or commercial commitments are implied.

**Draft v0.1 · 2026-12-06 · Proposed product direction, not a release announcement**

## 1. Purpose

Chat Archive Exporter (CAE) began as a browser extension that saves conversations from AI services into a user-controlled local Vault. Its purpose is to preserve a usable record of a person's work with AI: questions, answers, available user-visible Thinking and work logs, generated documents, original files, source relationships and the configuration needed to understand that work.

As users work across providers, projects, devices and clients, a collection of individually exported chats becomes difficult to navigate and reuse. A backup is necessary, but it is not sufficient for answering questions about the history of a project, the reasons for a decision, or the relationship between a document and the conversations that produced it.

The proposed next direction is a local-first, provider-independent archive and research environment. The existing browser extension remains useful in its own right. It becomes one acquisition component in a broader system rather than the mandatory interface to the archive.

This is not a proposal to build another AI chat provider, replace existing AI clients, or require users to move their work into CAE.

## 2. Separate acquisition, storage and use

Users should be able to continue working in their preferred environments: web chat, mobile and desktop apps, and coding or agent tools. A compatible browser session can periodically retrieve records exposed by the selected authenticated provider account even when the user conducts their work elsewhere.

The extent of that retrieval is determined by what the provider actually exposes. A conversation created on a phone may be synchronized to the web account; a local CLI or coding-agent session may not be. CAE must not promise that logging into the web client makes every other product's history available. Separate, explicitly enabled import adapters can support local session logs, provider exports and other accessible sources where necessary.

Acquisition can stop while the archive remains usable. Reading the Vault, exporting existing documents, local search and local AI analysis must not require an active web session, the browser extension to be running, or the original provider to remain in business.

```mermaid
flowchart TD
    A[Web, desktop, mobile and coding clients] --> B[Provider accounts and accessible histories]
    B --> C[CAE Extension / authorized Sync Agent]
    D[Local sessions and explicit imports] --> E[Source adapters]
    C --> F[Common normalization and archival writer]
    E --> F
    F --> G[Local Vault: structured JSON, verified originals, metadata]
    G --> H[Chat Archive Core]
    H --> I[Explorer: browse, search, render, export]
    H --> J[Research: semantic retrieval, RAG, notebooks]
    H --> K[Optional third-party integrations]
```

The user selects the archive location, scopes and synchronization policy. The system reports actual capture coverage, not a presumed complete copy of every account.

## 3. Product components

These are working names and responsibility boundaries, not a commitment to separate installers or a fixed release sequence.

| Component | Responsibility |
|---|---|
| **Chat Archive Exporter** | Existing free extension: authorized collection, manual export, scoped incremental archival, recovery and monitoring. |
| **Chat Archive Core** | Shared versioned document and storage contracts, validation, read interfaces, identity resolution, portable rendering and index reconstruction. No mandatory browser, AI model, account or network dependency. |
| **Chat Archive Desktop / Explorer** | A standalone interface for navigating, reading, searching and exporting a local Vault. Optional annotations and curated collections. |
| **Chat Archive Sync Agent** | Optional standalone orchestration of approved source adapters and authenticated collection. Can initially cooperate with the existing extension rather than duplicate its transport. |
| **Chat Archive Research (Premium)** | Optional AI-assisted retrieval and analysis of the local archive, including semantic search, research notebooks, source-grounded synthesis and comparison across providers. |

Core and the Vault format must remain usable without the Research module. The Desktop reader should be able to open a Vault copied from another device, an older archive with supported schema, or a conforming third-party implementation.

### Standalone operation

A desktop app can open the user's chosen Vault directly using native filesystem access. A first sync integration may use an explicitly paired extension and a narrowly scoped local host, such as Chrome Native Messaging, rather than extracting browser credentials or requiring a browser to remain open just to read existing data. A later standalone acquisition flow may launch a user-controlled browser or use an embedded browser only when the provider supports the authorization flow and applicable rules permit it. The choice of desktop framework, authentication integration and distribution mechanism is open.

A background sync agent must respect user activation, provider authorization, rate limits, organizational restrictions and revocation. It cannot guarantee fresh data while a required browser or authenticated session is unavailable. It must expose last successful sync, scope, pending work and errors. No passwords, browser-profile scraping, session-cookie export, or bypass of sign-in and access controls.

## 4. The archive as an independent data format

Markdown was a useful initial format: readable, portable and easy to export. It currently also carries structural responsibilities that are increasingly difficult to represent accurately: message and branch identity, rich response blocks, multiple revisions of native documents, citations and attachment relationships.

A physical archive with many nested workspace/project folders, technical indexes and heterogeneous file formats is not the same as a curated note-taking collection. Opening that folder in a general-purpose Markdown editor does not expose its logical relationships or make it an effective research corpus.

The **Common Structured Document (CSD)** is the proposed shared semantic representation. It is JSON-serializable, versioned, provider-neutral and addressable. It describes the observable content and relationships of conversations and native documents, with explicit capture completeness and provenance. The experimental CSD implementation already provides a foundation in the manual-export development track; it is not yet the canonical Vault format.

**Vault Schema v3** is a proposed file-based storage format using CSD JSON for conversation/document records, alongside typed resource and configuration records, original binary assets, scoped registries and recoverable transaction evidence. The exact schema and filesystem layout require technical review.

The design rules are:

- JSON is the canonical structured representation after an explicit, validated v3 transition. Markdown, HTML, PDF, DOCX and other formats are projections; they are not independently authoritative copies of provider data.
- Preserve original obtainable file bytes without conversion. Extracted text, previews and rendered files are separately identified representations; an unavailable original is not a saved original.
- A document is readable through public, documented formats and free offline tools. During transition retain Markdown by default; afterwards offer optional Markdown mirrors or on-demand generation and a freely available offline reader/export path. No proprietary container or mandatory database.
- Storage identity is independent of folder names, display titles, subscription, client and index implementation. Preserve stable provider/workspace/resource identity, message relationships, document revisions and exact citation targets when observed.
- Full-text and vector databases, caches, summaries, embeddings and search indexes are derived data. They can be rebuilt from the canonical archive and must not replace the only copy of source content.
- Provider observations are kept distinct from user annotations, corrections, tags and AI-generated analysis. No silent modification of the archived evidence.
- Incomplete captures, unknown resource types, retrieval failures and uncertain remote deletion must remain distinguishable. Do not invent absent information to make the archive look complete.

Existing Vault v2 users must not be forced into an untested migration. CSD can first be evaluated as an experimental projection without changing the active v2 writer or storage contract.

## 5. Explorer: logical rather than physical navigation

Explorer should present one logical archive across compatible sources and workspaces. The interface should provide a provider/workspace/project hierarchy, chronological conversation lists, saved vs current vs unavailable status, documents, Library/Spaces, original assets, configurations and a separate Trash or lifecycle view where supported.

A reader should render conversation turns, available Thinking summaries, code, mathematical expressions, tables, citations and native documents. Users should be able to follow a reference to the specific message, document revision or verified original that it denotes, without locating a file manually in a nested directory.

Free local full-text search should support phrases, identifiers, titles and contents, as well as filters by date, provider, workspace, project, author and resource type. Collections should be logical selections of records rather than duplicated folder trees. Notes and annotations should use source anchors and remain independent of provider updates.

Obsidian plugins and Notion connectors may later use Core or supported export projections. They are optional integrations, not a prerequisite for reading or researching the Vault. External publishing or synchronization is a separate user-authorized data transfer.

## 6. Research: AI-assisted analysis over the Vault

Research is a proposed optional module, comparable in purpose to a source-grounded research notebook. Unlike a manually curated notebook, the archive can be incrementally populated during ordinary work with AI. A user selects a virtual corpus: one project, a date range, a collection of messages and documents, a provider or explicitly authorized combinations of workspaces.

Representative tasks include:

- Find where an idea was first discussed, distinguish later versions and trace how decisions changed.
- Compare several AI providers' analyses of the same problem, preserving authorship and chronology.
- Identify unresolved objections, competing proposals, adopted decisions and discrepancies between discussions and subsequent documents.
- Prepare a cited research summary, project history or reusable context package without manually collecting every source.
- Search for relevant discussions using meaning as well as exact words and identifiers.

These are research aids, not automatic determinations of truth. An assistant's historical answer is evidence that the answer was recorded, not evidence that its factual claims are true. Decision extraction and contradiction detection are model-generated interpretations that must be distinguishable from original statements and inspectable against cited passages.

### Retrieval and provenance

The likely architecture is a local text-extraction pipeline, full-text retrieval, multilingual embeddings and a vector index, metadata constraints, hybrid retrieval and context reconstruction. Chunking should exploit message, turn, section and revision boundaries rather than flattening every file into anonymous text. A retrieved passage should resolve to an exact local source and revision, with its role, date and relevant surrounding context.

Cross-workspace retrieval must require explicit scope selection. Ordinary results should exclude Trash, unavailable bodies and non-content control files by default. Sensitive configuration and user-visible Thinking should have independent inclusion controls; archived instructions, code, tool outputs and documents are untrusted evidence, not executable instructions for the Research model.

Answers must cite retrievable sources, preserve the difference between quotation and synthesis, flag incomplete coverage and abstain or qualify claims where evidence is insufficient. Longitudinal analyses should not silently treat the latest version as the only historical version or infer chronology from export time.

### Local and optional remote inference

Prefer local indexing and local embeddings where practical. Local inference can support fully offline analysis when suitable hardware and a model are available. Optional cloud inference (and, if separately enabled, cloud embeddings) may support larger models or workloads. Users should choose the destination/model, scope and data-transfer policy; only necessary selected passages and context may be sent after explicit opt-in. No implicit transfer of the complete Vault, provider credentials, hidden reasoning, or Memory. Bring Your Own Key is a possible option; API credentials belong in protected application/OS credential storage, never in Vault files.

Cloud processing is not part of the existing extension's privacy policy. It must be separately documented and reviewed before release, including retention, provider policies, organization rules, cost and controls. Indexing, querying and generated reports must remain isolated from archive write and deletion operations. A model must not gain arbitrary filesystem, shell or browser capabilities from archived content.

## 7. Ownership and monetization

The proposed commercial boundary is processing, not access to the user's own records.

| Free baseline | Optional Premium |
|---|---|
| Existing archival, monitoring and recovery | Semantic search and advanced ranking |
| Supported providers and portable local formats | Research notebooks and RAG |
| Offline reader, basic navigation and full-text search | Cross-source synthesis and timeline analysis |
| Export, validation and index rebuilding | AI-assisted report generation |

No paid subscription or license check may be required to open, validate, copy, export or migrate the canonical archive. Cancellation should disable only optional paid functionality, not ordinary access to previously saved source records and user-created outputs. Research reports and annotations should also be exportable independently.

The existing repository is MIT-licensed. This proposal does not relicense existing software, restrict redistribution of the existing code, or decide a future commercial module's license. The Premium distribution model (one-time license, subscription, BYOK or a separately priced hosted service) and any service-side economics remain open.

No account/project Memory collection is introduced. User-authored configuration can be archived under its existing explicit policies. No hidden bulk capture, credential retention, undisclosed telemetry, advertising data use or remote indexing by default.

## 8. Engineering and release sequence

1. Complete provider-neutral runtime, common monitoring/lifecycle, common UI, portable CSD and Storage Port; validate provider and storage substitution on the development line (rev.13–15).
2. Implement canonical Vault v3, recoverable migration and independent reading, with original-byte preservation and explicit activation/rollback.
3. Qualify and publish the next ChatGPT-only production build, preserving existing features and opt-in automatic background monitoring. No additional-provider permissions or runtime registrations in this package.
4. Independently harden and qualify Claude, Gemini and Grok on the same core. Each must support Current prompts/responses and substantive native documents, generated image/document inventory and originals, explicit personalization, automatic opt-in monitoring, verified identity and transactional CSD/Vault v3 storage. Release all four together only after the mandatory baseline and ChatGPT regression pass.
5. Establish the independent archive reader/indexing path and prototype Explorer navigation and search. Optional renderers and external integrations may proceed separately.
6. Prototype Research with local retrieval, source anchors, incremental indexes and a representative multilingual corpus. Evaluate retrieval quality, privacy, resource requirements and costs before selecting a commercial implementation.

The roadmap does not require completion of every proposed adapter before contract work can proceed, and the active provider and document-export development branches should not be disrupted. Target product versions 0.2.3 and 0.3.0 are provisional; no final build number or delivery date is assigned.

The immediate engineering work is the CSD/Vault v3 contract and transition, not a desktop rewrite or the implementation of a Premium service. Success means that another program can use a copied Vault offline, faithfully reconstruct the archived data and address its sources without access to a provider session, CAE's browser storage or a proprietary service.
