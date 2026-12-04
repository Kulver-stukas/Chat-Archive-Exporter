# Exporter family — technical research for Chat Archive Exporter

**Research date:** 2026-12-04–05  
**Status:** reference / implementation research, not an approved implementation specification  
**CAE baseline:** 0.2.0.29 (0.2.0 rev.7.3); accepted runtime `8436d84d1e3c9f29aefbffb6dcf80ebee8246ecf`; repository snapshot `e8b7c279a7899143340d4a6721c90284ee4403f3`  
**Scope:** four related, single-provider Chrome extensions: ChatGPT Exporter, Claude Exporter, Gemini Exporter and Grok Exporter. This consolidates the original ChatGPT Exporter review and the subsequent review of its three companion products. It is intended to let future CAE development start with targeted validation rather than repeat bundle archaeology.

## 1. Executive decision record

The useful part of this family is not another export UI or storage engine. It is the provider-specific acquisition and interpretation of conversation trees, user-visible thinking, references, native documents, and generated resources.

- **Claude first:** structured conversation trees, project metadata/files/docs, Artifacts and Deep Research, and attachment locators. Combine these findings with the earlier AI Chat Saver, Kortex and Hasura/PromptQL investigations for account discovery, pagination and configuration.
- **Gemini second:** authenticated batchexecute request shape, account-route handling, cursor pagination, Canvas/immersive and media/citation normalization. The transport is less stable and requires its own completeness and identity validation.
- **Grok third:** response-node graph, visible branch selection, typed cards, citation/search/X-post metadata and generated resource representations. Some edge cases in the reference implementation are demonstrably lossy.
- **ChatGPT maintenance independently:** preserve the mature API-first path and DIL fallback; investigate native documents separately from binary originals and external media separately from generated images. These improvements should serve Claude and later adapters without destabilizing the accepted release.
- **Defer Cowork and similar agent sessions** until ordinary Claude export is proven. They are a different data source, not just another kind of chat.
- Do not import the reference exporters' proprietary bundles, branding, telemetry, remote export services, credential relay or broad permission model. Implement independently; the observed code is evidence about data shapes, not licensed source for reuse.

The existing CAE provider boundary and common Vault writer are the integration points. Do not introduce a new Vault schema, a mandatory database, a wholesale refactor or an extra pre-provider release series solely on the strength of this review. The proposed sequence in [TODO_v0.2.md](../../TODO_v0.2.md) remains controlling until the maintainer changes it.

## 2. Evidence and reproducibility

### 2.1 Examined distributions

All four are Manifest V3 packages. The archive suffix `_0` is not part of the manifest version. The extension IDs were derived from manifest keys and cross-checked against the family links. The ZIP checksums identify the exact supplied bytes, not an asserted official release signature.

| Product | Manifest version | Input archive | Chrome extension ID | SHA-256 (ZIP) |
| --- | --- | --- | --- | --- |
| ChatGPT Exporter | 6.13.2 | `6.13.2_0.zip` | `ilmdofdhpnhffldihboadndccenlnfll` | `5660e2a13b988b8390487abe48b889946897040aa3931ffc3dd49b1b426310b0` |
| Claude Exporter | 3.10.2 | `3.10.2_0.zip` | `elhmfakncmnghlnabnolalcjkdpfjnin` | `bc8d82f308477665c0ef1416fd3c2fc452ac5e8b589be63d13340ada2a2cf28d` |
| Gemini Exporter | 4.7.3 | `4.7.3_0.zip` | `jfepajhaapfonhhfjmamediilplchakk` | `eacf2661d77587a3e5c1e10a04a5d1d5150c2d23c9f467e11c761af140fd9c07` |
| Grok Exporter | 2.5.1 | `2.5.1_0.zip` (also supplied as `2.5.1_0(1).zip`; identical SHA-256) | `gjoigaflapfgapfebiajiolclnpfneao` | `8cc9241c40f3e2b3c6bf73dfe7a93b6f58425e85488c5c611602aace9da8d9bc` |

**Do not confuse Grok Exporter 2.5.1 with Kortex 2.5.1.** They are separate distributions. Use the manifest identity and checksum, not the numeric filename alone.

### 2.2 Method and evidence levels

- **Static:** unpacked manifest and JavaScript bundles; located request construction, parsing, branching, file resolution, rendering and error paths. Bundles are minified; symbol names below are useful search anchors only for these exact versions. Search for literal protocol fields when analyzing a later version.
- **Synthetic:** isolated Grok branch/card functions executed in Node.js against seven artificial cases; outputs recorded in section 6.4. The earlier ChatGPT investigation also checked representative LaTeX strings and compared an actual Markdown export with the thinking extraction path.
- **Historical:** related project research and the CAE baseline documents are used to identify integration points, not to certify the reference packages.
- **Proposed:** CAE-specific design, priorities, fixture matrix and acceptance criteria. They are not implemented by this report.
- **Unverified live:** no authenticated execution of these three companion extensions or their provider endpoints, no live API traces, no cross-account validation, no complete binary fidelity or pagination audit. An endpoint present in a bundle is not a stable API contract, evidence of authorization, or proof that it still works.

To reproduce the static inspection, unpack only the relevant archive, inspect `manifest.json`, `content.js` and the page hook identified below; search for the strings in sections 3–6. Format a local working copy if necessary. Re-extract only the relevant function for a synthetic test. The distributions are not included in this public repository. No customer data, credentials, signed URLs, proprietary code extracts or private diagnostics are committed.

### 2.3 Manifest and entry-point map

| Provider | Content script hosts | Page-context hook | Declared extension permissions / host permissions |
| --- | --- | --- | --- |
| ChatGPT | chat.openai.com, chatgpt.com | `inj.js` | storage, activeTab; developer-domain host permission |
| Claude | claude.ai | `incognitoCompletionHook.js`, MAIN at document_start | storage; developer-domain host permissions |
| Gemini | gemini.google.com | `geminiPageHook.js`, MAIN at document_start | storage; `<all_urls>` |
| Grok | x.com, grok.com | no separate page hook declared in manifest | storage; developer-domain and assets.grok.com host permissions |

All have `content.js`, `background.js`, `contentweb.js`, `options.js` and `popup.js`; `contentweb.js` is associated with developer sites. Do not infer privacy behavior solely from these declarations. In particular, Gemini's all-host permission is not required as a CAE design default.

## 3. ChatGPT Exporter 6.13.2 — original reference

### 3.1 Acquisition and conversation structure

Primary source: `content.js`, with `inj.js` as a page bridge.

| Search anchor | Observed role |
| --- | --- |
| `/api/auth/session`, `accessToken` | Existing-session authentication path |
| `/backend-api/conversation/` | Structured conversation retrieval |
| `mapping`, `current_node`, `parent`, `children` | Conversation graph; selection of a current branch, also informed by displayed messages |
| `window.fetch`, `window.postMessage` in inj.js | Intercepts authorization information on backend calls and passes it across page contexts |

The implementation obtains the current branch from structured data rather than assuming the rendered DOM contains all messages. It does not export all alternative branches simultaneously. Shared and temporary chat routes have separate paths; temporary/incognito export is outside the current CAE scope.

**Do not reproduce the credential relay.** The reviewed hook can post a Bearer value to the page with wildcard target origin. That is a risk surface, not evidence of a demonstrated leak. CAE already has isolated-tab authentication and original-transfer policy; retain those boundaries. No access tokens, cookies or signed original links in logs, fixtures, messages to unrelated contexts or Vault indexes.

### 3.2 Message normalization, reasoning and citations

Key fields for future regression tests:

| Anchor | Meaning / observed handling |
| --- | --- |
| `content.parts` | Ordinary message body |
| `metadata.model_dil_v2.fallbackMarkdown` | Preferred usable textual fallback for some structured/DIL messages |
| `content_references` | References and links; recover actual inline targets rather than exporting only UI labels |
| `metadata.reasoning_status`, `metadata.reasoning_title` | Visible reasoning state/stage |
| `content.content_type = "thoughts"`, `content.thoughts[]` | User-visible summaries and content blocks |
| `content.content_type = "reasoning_recap"` | Recap |
| `metadata.finished_duration_sec` | Elapsed time |
| `metadata.search_result_groups` | Search result metadata |
| `channel = "analysis"` | Filtered from ordinary answer selection |
| `math_block_widget_always_prefetch_v2` | Special math block representation |
| Writing blocks | Extracted textual content and selected metadata |

The earlier exported sample contained visible stage headings, recap and a 16-second duration consistent with the code. These are client-exposed summaries/stages, not hidden internal model reasoning. Preserve the distinction in data and user-facing descriptions; do not seek inaccessible internal traces.

API-first Markdown transformation preserves ordinary lists, headings, code fences and tables. LaTeX delimiter conversion to dollar notation is useful, but prior synthetic strings exposed potential modifications within inline code and tilde-fenced code; backtick-fenced blocks were protected. DOM fallback uses Turndown/GFM and extracts original KaTeX LaTeX from an annotation, using the display class to select inline/block rendering. CAE should keep syntax-aware protection for code, preserve literal markup, and not infer math from displayed glyphs.

### 3.3 Limits and CAE implications

The product is primarily a current-conversation reference, not evidence of exhaustive workspace enumeration or all originals. The initial review found PostHog and developer backend code; the Markdown path builds a local Blob. This does not establish the absence or presence of remote transfers in every other path.

CAE already contains corresponding API, normalization, citation, Markdown and file policies. Reuse the existing code, not the reference bundle. Test DIL fallback and inline/internal link/citation positions against the exported Markdown. Keep generated resource pointers, native writing/document blocks, externally sourced image references and binary originals distinct. No new ChatGPT API route or support claim is authorized by this document.

## 4. Claude Exporter 3.10.2 — first external provider

Primary file: `content.js`. Symbols below refer to the supplied version, not a public Claude SDK.

### 4.1 Current chat and tree

Observed GET routes (relative to the signed-in Claude web app; placeholders are symbolic):

| Route | Observed role |
| --- | --- |
| `/api/organizations/{org}/chat_conversations/{id}/latest` | Latest representation |
| `/api/organizations/{org}/chat_conversations/{id}?tree=True&rendering_mode=messages&render_all_tools=true` | Tree representation, including tool rendering |
| `/api/chat_snapshots/{id}` | Shared snapshot |

The normal chat path requests latest and tree representations concurrently. The bundle reads the `lastActiveOrg` cookie as an organization hint. This is not sufficient to verify account identity or authorization.

The `Rm` path chooses the tree and falls back to the snapshot/linear representation. Search `current_leaf_message_uuid` and `parent_message_uuid` to locate the active-chain traversal. It can use preceding array elements when a root parent is missing. Same-role adjacent content can be merged, original IDs can be lost, and intermediate changes can be hidden from the final export. Do not copy these fidelity compromises.

**CAE implementation direction:** preserve provider message UUIDs, parent links, source ordering and message boundaries; record how the selected branch was resolved. Keep alternative branches distinguishable, even if initial Markdown renders only the verified current branch. Missing ancestors, cycles and conflicts between latest/tree responses must be diagnosable. Preserve exposed thinking, redacted thinking markers, tool events and results as distinct categories, without converting unavailable text to ordinary assistant prose. Do not interpret a share snapshot as full history or authenticated workspace membership.

For organization listing, full conversation inventory, project membership and configuration, also consult the prior Hasura/PromptQL and AI Chat Saver/Kortex studies. Their routes must still be validated separately; this reference package does not establish exhaustive list coverage.

### 4.2 Projects: independent inventories

Function anchor `fm`: three concurrent calls.

| Route | Intended resource |
| --- | --- |
| `/api/organizations/{org}/projects/{id}` | Project metadata |
| `/api/organizations/{org}/projects/{id}/files` | Project file records |
| `/api/organizations/{org}/projects/{id}/docs` | Project native document records |

Anchor `jm` helps locate conversion of project resources; retain file UUID, name and size where supplied, and document content separately. A file inventory, a native document collection and a project instruction are not interchangeable. A failed or inaccessible collection must not be treated as empty or trigger removal of archived files. Concurrent calls can succeed independently; preserve their separate status. Verify all pagination, identity and project instruction fields on an authorized test account before treating the result as complete.

### 4.3 Artifacts and Deep Research

This is a particularly useful discovery for the CAE native-document problem.

| Anchor | Static finding |
| --- | --- |
| `$m` | Artifact registry with create/update/rewrite, versionOf/latestOf |
| `md_citations` | Identifies a research-oriented artifact representation; citations are separate data |
| `Km`, `Zm` | Research-report conversion and reference deduplication |
| `Hm`, `antArtifact` | Older embedded artifact representation and nested-fence handling |

Artifact types include Markdown, code, HTML, React/JSX, SVG and Mermaid. The record identity and version sequence matter independently of its type or filename.

A registry can reconstruct document state from tool events, but the reference implementation uses a simple old-string/new-string replacement on updates; it does not verify match uniqueness or all preconditions. Repeated create events for an existing ID can overwrite a prior registry entry. CAE should use deterministic event order, retain revision/parent identity, detect unmatched or ambiguous patches and preserve the last verified revision rather than silently fabricate one. A research report's body and citations should remain linked by stable reference IDs; deduplicate rendered bibliography entries, not distinct citation occurrences. Do not execute exported HTML/JSX/SVG/Mermaid or embedded scripts. Store content as inert data; any preview must have a separate controlled renderer.

Proposed use: introduce native-document decoding for Claude as a distinct provider output category alongside messages and originals. Apply the same concept to ChatGPT Canvas/writing/research and future Gemini Canvas, where evidence allows. This is not a claim that their underlying protocols or patch semantics are identical.

### 4.4 Generated files, attachments and linked sources

| Search anchor / route | Observed behavior |
| --- | --- |
| `present_files` | Resolves a generated file path to a download locator |
| `/api/organizations/{org}/conversations/{id}/wiggle/download-file?path={path}` | Conversation-generated file retrieval candidate |
| `SendUserFile` | Matches tool-result attachment records by path |
| `/api/organizations/{org}/files/{file_uuid}/contents` | File UUID-based contents candidate |
| `preview_url` | Preview representation used for some attachments |
| `sync_sources` | References to synced/connected sources, including Drive/MCP |

A locator is not a verified original. Resolve only explicitly selected, scoped references; verify source identity, response status, MIME, expected size/hash where supplied, and actual committed bytes. Do not store temporary signed URLs or infer source ownership from a filename/path. Preview, unavailable original, link-only and native document are separate outcomes. Respect authorization failures; no retry mechanism designed to circumvent them.

### 4.5 Cowork / agent sessions (deferred)

Static discovery: a separate event-oriented acquisition path.

| Route or field | Observed role |
| --- | --- |
| `/v1/code/sessions?limit=100&tags=cowork-remote&include_trigger_sessions=true` | Session discovery; cursor; organization-scoped request |
| `/v1/code/sessions/{id}` | Session metadata |
| `/v1/code/sessions/{id}/events?limit=500&cursor={cursor}` | Event pagination |
| `sequence_num` | Ordering of collected events |
| Client/worker event sources | Reconstruction of user and assistant text, tool_use and tool_result |

The code maps a conversation to its Cowork session, paginates events (bounded to 200 pages of 500), sorts by sequence number and reconstructs a message-like projection. A cap is not proof of an exhausted list. No comprehensive handling of all event types or thinking was established. Session listing and event stream are not interchangeable with ordinary Claude chats, and `include_trigger_sessions` is not permission to archive schedules or other users' sessions. Defer this to a separately approved capability with explicit scope, completion and event completeness semantics.

`incognitoCompletionHook.js` is a MAIN/document_start fetch hook that observes incognito completion context, including organization/conversation IDs. Record this as an implementation detail of the reference, not an adopted feature. CAE does not need to monitor temporary chats for the current roadmap.

## 5. Gemini Exporter 4.7.3 — transport and rich content

Primary files: `geminiPageHook.js` and `content.js`.

### 5.1 Request discovery and pagination

The MAIN-world hook at document_start instruments XHR open, setRequestHeader and send to observe the web client's request context for RPC `hNvQHb`. Search anchors: `_reqid`, `x-goog-ext-`, `WIZ_global_data`, `FdrFJe`, `cfb2h`, `SNlM0e`, `Im6cmf`. The content script can also parse page script data as fallback. These fields are session-dependent; they must not be persisted or exposed in diagnostics. The observed page-message transport passes raw context; CAE must not duplicate this exposure.

- RPC endpoint: `/_/BardChatUi/data/batchexecute` (with account path variation, e.g. `/u/N`).
- RPC method ID: `hNvQHb`.
- Observed positional request value: `[conversation_id, 100, cursor, 1, [0], [4], null, 1]`.
- Response framing: `wrb.fr` envelope; decoded payload position 0 supplies items and position 1 the next cursor.
- Reverse each returned page and prepend it to earlier accumulated output to restore chronological order.
- Reference cap: 50 pages, up to 100 entries per page; it also stops on a short page even when a cursor might remain, and no repeated-cursor protection was established.

An account index `/u/N` is a routing hint, not stable identity. The implementation has index-derived fallback message IDs; these are unsuitable for incremental archival if pagination or earlier messages change. Verify the signed-in account identifier independently, keep a provider-owned opaque cursor, preserve stable upstream IDs when available, and classify capped/short/repeating/failed reads as incomplete unless terminal evidence is established.

The package supports ordinary, Gem-related and shared routes. It falls back from API to DOM on errors, including authorization/rate-limit cases. The useful idea is a separately identified fallback with attempt diagnostics, not silent substitution. An unauthorized, rate-limited or malformed structured result must not turn into a verified complete export because some content is displayed. DOM can supply a bounded, explicitly partial manual snapshot of visible content where permitted; it cannot establish full inventory or lifecycle.

This request-observation approach may be a useful independent reference for the Usage Meter extension's dynamic Gemini transport. It does not establish a solution for that project's usage GraphQL operation or rotating query signature.

### 5.2 Native documents and structured content

| Search anchor | Static finding |
| --- | --- |
| `Pg`, `Rg` | Rich response and immersive content parsing |
| `immersive_entry_chip` / `guc:immersive_entry_chip:` | Native immersive/Canvas reference marker |
| `http://googleusercontent.com/immersive_entry_chip/` | Pseudo-link representation; not proof of a downloadable file |
| `MARKDOWN`, `HTML`, `REACT`, `SVG`, `FLASHCARDS`, `STORYBOOK` | Supported immersive representations in bundle |
| `deep_research_confirmation_content` | Research confirmation/plan marker; not necessarily the final report |
| `image_collection`, `image_retrieval`, `image_generation_content` | External or generated image representations |
| `generated_video_content`, `youtube_content`, `chess_content` | Additional structured media/widget content |

The parser recognizes nested content and filename/type markers. Preserve a native object's actual available content, identity and version if known, and source reference separately. Do not infer a binary original merely from a pseudo-URL, an immersive filename, or a generated rendering. A plan or confirmation must not be mislabeled as a completed research artifact. Unknown typed blocks should have an explicit loss/unsupported status and a safe textual fallback if present.

### 5.3 Citations and external images

- `_g`: extracts image/source URLs, source name, dimensions and contextual collection/alt/caption information from structured media.
- `image_agent_tag_*` and `lmdx_image`: link structured image references to media results.
- `Cg`: maps citation occurrences using positions in text; `Og` adjusts positions when splitting content into segments.

Keep source and displayed-media references separately. The observed field named sourceUrl may itself be an image URL; verify whether a provider supplies the actual source page. Do not guess that a search thumbnail is the original file. Preserve occurrence association when transforming Markdown. A missing citation or unresolved image reference is not a reason to drop the rest of the message.

These mechanisms are relevant to CAE's external illustration issue (#18) and to common rich-content decoding. They do not prove the schema of ChatGPT's `image_group` DIL markers or establish that the referenced external images are downloadable. Initially, retain authorized, durable source links/metadata; local external-media capture is a separate opt-in policy with provenance and byte validation.

## 6. Grok Exporter 2.5.1 — response graph and cards

Primary file: `content.js`; manifest includes grok.com and x.com. The reviewed code recognizes ordinary `/c/{id}` and project-context `/project/{project_id}?chat={id}` routes.

### 6.1 Acquisition

| Route | Purpose |
| --- | --- |
| GET `/rest/app-chat/conversations_v2/{id}?includeWorkspaces=true&includeTaskResult=true` | Conversation metadata |
| GET `/rest/app-chat/conversations/{id}/response-node?includeThreads=true` | Response-node graph |
| POST `/rest/app-chat/conversations/{id}/load-responses` | Retrieve bodies by `responseIds` array |

POST here is an observed data retrieval operation, not permission for arbitrary provider writes. Confirm semantics with a read-only test account. The reference sends all response IDs together; bounded batches and complete reconciliation are preferable for large conversations. Metadata failure can fall back to the document title. The reviewed path has `userData: null`; verified account/workspace identity and complete conversation inventory are not established. Do not use a successful body fetch or project route as proof of scope.

### 6.2 Branch selection

Function `Z` reads visible response IDs from `div[id^=response-]`. Function `J` builds a map keyed by `responseId`, selects the last visible matched ID if possible, otherwise the newest non-partial leaf by `createTime`, and walks `parentResponseId` with a seen set, reversing the result. This is a useful approach when the graph does not expose a definitive current-leaf pointer.

CAUTION: a visible ID can still be partial, and missing ancestors/cycles can truncate the selected chain. The newest leaf is an inference, not evidence that the user selected it. Record verified active branch, inferred branch and partial graph separately. Preserve original response IDs, parent links, timestamps and streaming state; never mark an inferred truncated chain complete.

### 6.3 Rich response/card resolution

| Anchor | Observed role |
| --- | --- |
| `cardAttachmentsJson`, `te` | Parse array entries that may already be objects or serialized JSON |
| `grok:render`, `card_id` | Inline card pointer |
| `rendered_file_card`, `render_file`, `re` | Match file card; prefers URL over preview_doc_url, then thumbnail |
| `generated_image_card`, `render_generated_image`, `ne`, `ae` | Resolve generated images through card/chunk metadata |
| `generatedImageUrls` | Additional generated image URL list |
| `image_chunk`, `image_chunks`, `progress` | Candidate image state |
| `webSearchResults`, `citedWebSearchResults`, `xposts`, `citedXposts` | Search/citation and social-source metadata |
| `fileAttachmentsMetadata`, `streamErrors` | Attachments and incomplete/error context |
| `steps` | Exposed thinking/tool event data where supplied |

Relative assets are mapped to `https://assets.grok.com/` in the reference. The file-card ranking selects a preferable locator, not necessarily verified original bytes. The image path picks progress/latest candidates; it does not enforce a 100% completion condition, and the presence of an inline marker can suppress the fallback image list when a card is missing. Preserve unresolved markers, consider alternative evidence without falsely declaring original completeness, and distinguish preview/partial/complete/unknown.

### 6.4 Synthetic evidence (executed)

Seven cases were executed in Node.js using isolated functions from the exact bundle. Inputs were invented, not user data. No full extension/browser execution was performed. The following table is sufficient to reproduce the observed behavior without vendor code in this repository. In the branch cases, r is the root, x is an older leaf and y a newer sibling; visible IDs are ordered as displayed.

| Case | Synthetic input | Actual observed result | Required CAE behavior (proposed) |
| --- | --- | --- | --- |
| Visible older branch | r, x, y; visible r,x | r,x | Preserve explicitly selected older branch |
| No visible evidence | r, x, y; no visible IDs | r,y | Mark selection inferred, not verified active |
| Missing parent | x points to absent parent; visible x | x | Mark truncated/partial |
| Visible partial leaf | y has partial=true; visible y | r,y | Preserve partial status; no completed export claim |
| Orphan image card | inline generated-image marker points to missing card; generatedImageUrls contains known.png | empty list | Preserve unresolved marker and consider fallback metadata |
| In-progress image | image card with progress=20 and preview.png | assets.grok.com/preview.png | Do not classify as completed original |
| Competing file cards | same ID, one preview_doc_url and one url=original | card with url=original | Prefer candidate but verify byte retrieval |

Actual branch/image/file outputs were:

```json
{"visibleOldBranch":["r","x"],"fallbackNewest":["r","y"],"missingParent":["x"],"partialVisible":["r","y"],"orphanImage":[],"partialImage":["https://assets.grok.com/preview.png"],"fileCard":{"id":"f","type":"render_file","url":"original"}}
```

The result labelled original is just a synthetic locator string. These tests expose parser behavior, not real file availability. Add independent CAE fixtures for these failures before implementing Grok.

## 7. Cross-provider comparison and implementation boundary

| Capability | ChatGPT 6.13.2 | Claude 3.10.2 | Gemini 4.7.3 | Grok 2.5.1 |
| --- | --- | --- | --- | --- |
| Current conversation | mapping/tree | latest + tree | batchexecute paginated entries | metadata + response graph + bodies |
| Active branch | current_node / display | current_leaf_message_uuid | RPC order, branch semantics unverified | DOM IDs or inferred latest leaf |
| Exposed thinking | thoughts/recap/duration | typed message/tool blocks | structured response segments | steps / tools |
| Native document representation | writing/DIL | Artifacts and research | immersive/Canvas and research markers | rendered cards; native revision model not established |
| Project evidence | not the main subject of this reference | project metadata/files/docs | Gem routes; complete project inventory unverified | project route and workspace metadata |
| Original candidates | existing pointers/links | wiggle path and file UUID | structured media/immersive references | cards, assets |
| External media/citations | DIL/content_references | md_citations, source references | image markers, offsets | search/X posts/card IDs |
| Exhaustive workspace export | not established | not established | not established | not established |

The observed serializers and routes are not interchangeable, even where their UIs resemble one another. The shared part should be the CAE content contract, rendering and guarded storage; each provider owns transport, identity verification and interpretation of its raw payloads.

### 7.1 Existing CAE integration points

Read [ARCHITECTURE_v0.2.0.md](../../ARCHITECTURE_v0.2.0.md), [VAULT_SCHEMA_V2.md](../../VAULT_SCHEMA_V2.md), [COMMON_VAULT_WRITER_rev7.1.md](../../COMMON_VAULT_WRITER_rev7.1.md) and [TODO_v0.2.md](../../TODO_v0.2.md) before changing implementation.

- `contracts/provider.js`: provider descriptor, scope/identity, operation facade and registry contract.
- `providers/registry.js`, `providers/chatgpt/descriptor.js`: composition root; only ChatGPT is registered at the reference baseline.
- `providers/chatgpt/http.js`, `api.js`, `normalize.js`, `original-policy.js`, `config-inventory.js`, `library-inventory.js`, `markdown-profile.js`: current provider-owned operations and conversion.
- `content.js`, `lib/tab-bootstrap.js`: tab bridge and eligibility. Do not let generic consumers acquire provider-specific session assumptions.
- `lib/markdown-primitives.js`, `lib/markdown.js`, `lib/export-selection.js`, `lib/source-transfer.js`, common writer: shared normalized rendering, selection and guarded transport/storage.
- Keep existing ChatGPT Vault paths and legacy compatibility. Scope any new provider by provider and verified account/workspace, not display name or browser route. Test equal opaque IDs in different providers and same-named workspaces.

The proposed additional abstraction should be introduced only when the first Claude vertical slice needs it. Two concepts are useful: a provider-owned **Native Document Resolver** (structured document identity, exposed revisions, content, patches and citations) and a **Rich Content Resolver** (citations, media, cards, unknown blocks). They need not become separate classes or modules immediately. They must not turn raw provider response shapes into a generic worker API.

### 7.2 Suggested normalized categories (not a schema migration)

| Category | Minimal semantics to retain |
| --- | --- |
| message | provider ID, parent/branch, role, order, timestamps where exposed, ordered content, completeness |
| thinking | visible summary/stage/recap, elapsed duration, redaction marker, source message |
| citation | occurrence/anchor, stable reference identity where exposed, target/source metadata |
| nativeDocument | provider object identity, type, available content, conversation/project relationship |
| documentRevision | revision/event identity, predecessor, order, patch/replace semantics, reconstruction state |
| resource | provider-owned locator reference, original/preview distinction, MIME/size/hash evidence, transfer result |
| externalMedia | source page vs media URL, attribution/alt/dimensions, generation vs retrieval, unresolved reference |
| toolEvent | exposed event identity/type/order, associated result; distinguish service noise from user-visible content |

Field names above are provisional. Prefer the smallest extension of existing contracts that represents actual fixtures. Do not persist raw session data. Preserve order and stable identity across content normalization; use derived display labels separately.

Completeness must be explicit at three levels: inventory, conversation/branch, resource/document. A list that stopped early is not complete; an inaccessible item is not deleted; a successful fetch is not a successful Vault commit; a preview is not an original; a document plan is not the final report. Unknown data must not erase previously verified content. Existing writer claims, recovery, conflict handling and receipt verification remain authoritative.

## 8. Connection to current CAE defects and backlog

### 8.1 Library 403 and native documents

A recent maintainer report observed HTTP 403 for a ChatGPT Library item through the file download route and suspected a native Canvas/Writing representation. That is a hypothesis, not a confirmed diagnosis. A 403 alone does not demonstrate that an item is Canvas or that a particular alternate endpoint works. First classify the catalog record by observed resource kind, IDs and actual source metadata; distinguish denial, missing original, native document, preview and link-only. For a native document, locate a permitted content representation (conversation block or provider document record); do not treat it as a failed binary download by default. When the type cannot be verified, retain the catalog entry and a clear unresolved outcome. Never circumvent access denial.

Claude Artifacts and Gemini immersive objects are concrete precedents for treating document state independently of binary attachments. This makes a targeted Native Document Resolver investigation worthwhile for ChatGPT maintenance and Claude, without claiming a shared API or approving a Vault format change.

### 8.2 External illustrations and inline links

Gemini media/citation offsets and Grok card IDs are useful precedents for resolving references to structured data, rather than replacing markup based solely on a regex. CAE should preserve inline/internal links and source attribution, then optionally archive verified external media under an approved policy. Search-result media is not a generated image or an uploaded file. A durable link is useful even when no original can be captured. Existing issue #18 and the current renderer backlog are independent of the provider launch.

## 9. Proposed development sequence

Priorities below describe research and implementation dependencies, not changes to release numbering or the accepted backlog.

| Priority | Work | Exit condition |
| --- | --- | --- |
| P0 | Targeted stable maintenance: triage genuine regression failures and native-document/Library classification; preserve writer semantics | Reproduce on authorized sanitized fixtures, no data loss or unverified success claims |
| P0 | Provider boundary audit + synthetic second provider | Existing Current/manual/Vault path proves provider and workspace isolation without schema rewrite |
| P0 | Claude read-only Current + manual Markdown | Verified organization/account, branch/order, exposed thinking, citations and native artifacts; user UAT |
| P1 | Claude Chats inventory and selected export | Proved terminal pagination, project membership, incomplete/error status and stable identity |
| P1 | Claude Vault + Projects/Sources/configuration, originals | Existing common writer and renderer; verified committed bytes/content; physical two-provider isolation |
| P1 | Scoped monitoring only after lifecycle/revision evidence; rich-content improvements independently | Explicit opt-in, verified scope and completion, interruption recovery, no deletion on partial list |
| P1 | Gemini, then Grok | Same vertical-slice gates; dedicated transport/card/document fixtures |
| P2 | Cowork/agent sessions; broader alternate-branch archive; optional external media byte capture | Separate approved scope and semantics; explicit resource/origin policy |

Independent JSON/HTML manual formats and local PDF/DOCX rendering can follow their own plan. They do not change the Vault's primary Markdown plus obtainable native originals. NotebookLM remains a later candidate. A visible feature is not advertised as supported until authenticated UAT passes.

## 10. Verification checklist for future development

Use new, minimal, sanitized fixture samples from the user's own authorized test sessions; never commit customer conversations, auth state or raw unredacted traces. Preserve the date, provider/build, shape and evidence outcome. Test no more accounts or resources than explicitly selected.

| Area | Required cases |
| --- | --- |
| Identity | Two accounts/organizations; same display name; switch during job; expired session; ambiguous URL routing; identical conversation IDs across providers |
| Inventory | Empty vs inaccessible vs error; multiple pages; short page with next cursor; repeating cursor; missing terminal evidence; throttling; project/archived membership |
| Graph | Root/leaf, older selected sibling, missing parent, cycle, disconnected nodes, partial stream, regenerated/edited messages, stable order and IDs |
| Message text | User/assistant separation; exposed thinking/recap/duration; redacted segment; unknown block; multiple citations; escaped/internal link; DIL fallback; literal code and LaTeX |
| Native document | Create/update/rewrite; duplicate create; ambiguous/no-match patch; multiple versions; unknown type; research plan vs report; citations; no execution |
| Files/media | UUID vs path; identical filenames; original/preview/thumbnail; HTTP 403/404/429; signed URL expiry; MIME/size mismatch; partial image; unresolved card; hash/commit evidence |
| Storage | Same Vault with two providers, same-named workspaces, existing ChatGPT migration, user-edited files, aborted transfer, claim contention/recovery, local offline readability |
| Monitoring/lifecycle | Opt-in and disable; stable revision; incomplete list does not trigger Trash; archived/moved vs deleted; no writes to provider; no account/project Memory |

Record the verification layer for each result: decoder fixture, mocked transport, browser UAT, and physical Vault verification are different claims. A new adapter must not reduce existing ChatGPT regression coverage. The accepted CAE baseline documents 111/121 native suites passing, ten historical failures, zero timeouts; this report does not rerun or waive that gate.

## 11. Related research and outstanding evidence

Earlier project material (titles for lookup in the project research archive; these supplementary files were not located in the repository snapshot and are not being republished by this report):

- `Chat-Archive-Exporter-Multi-Provider-Research-2026-11-16.md` — Kortex 2.5.1 and AI Chat Saver 2.14.3; multi-provider architecture, inventories, pagination, normalization and local archival policy.
- `ChatGPT-Анализ расширений Chrome.md` — original ChatGPT Exporter 6.13.2 and AI Chat Saver review, sample thinking/Markdown export and math edge cases.
- `CAE-AI-Exporter-4.6.3-review-2026-11-29.md` — separate AI Exporter research, particularly links/citations.
- `CAE-metadata-and-libraries-2026-12-02.md` — metadata and Library investigation.
- `ChatGPT-Архивирование иллюстраций.txt`, `ChatGPT-Ошибка экспорта Library.txt`, `ChatGPT-План дальнейших работ.txt` — external-media problem, Library error and next development sequence.

The previously investigated AI Chat Saver and Kortex remain more relevant to bulk enumeration and shared provider architecture than the current-chat companion exporters. Do not infer that all four companion packages can archive a complete account. Hasura/PromptQL research remains the separate Claude account/configuration lead.

**Remaining work before implementation:** authenticated verification of provider identity, accessible API shapes, exact cursor semantics, project membership, revision and lifecycle signals, exposed thinking, real downloadable original bytes and native document coverage; independent CAE fixture and regression tests. The report is a dated static reference plus bounded synthetic findings, not a claim of current live endpoint compatibility or permission to bypass provider access controls. Update it with dated, narrowly scoped findings when the relevant adapter is implemented; retain the original package checksums and historical observations.
