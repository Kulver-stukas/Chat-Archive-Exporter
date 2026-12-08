# Current Conversation — 0.2.3 rev.4

> **Integration update — 2026-12-08.** The accepted [0.2.2 roadmap](development/0.2.2-architecture-completion-roadmap.md) retains the read-only Current contract and common selection; strict capture/export convergence is rev.12 and shared UI retirement rev.14. This is historical rev.4 evidence, not the latest UI behavior.

Baseline: 0.2.2.11 / commit `137b7a1be0d099d18cf3bacfa1a4c75fe2f8dd93`.

## Ownership

| Layer | Responsibility |
| --- | --- |
| Provider API/normalizer | On demand, verify workspace and current conversation, read provider data, validate branch and translate it to the common preview record. No timers, UI or monitor enrollment. |
| `lib/current-conversation.js` | Refresh cadence, progress follow-up, event coalescing, UI observation leases, retry deadlines and stale binding rejection. |
| `lib/activity-hub.js` | Deliver normalized hints independently to Current and background monitoring after checking the actual tab provider. |
| `lib/network-activity.js` | Register narrow non-blocking browser listeners and pass method/URL/status metadata to passive provider classifiers. No network calls or body/header access. |
| `lib/tab-activity.js` | Sample passive page profiles under separate monitor authorization or short Current leases. Stop expired/unsubscribed sampling. |
| `ui/provider-shell.js`, `panel.js` | Project results into existing shared message rows, preserve selection/expansion, display progress and invoke strict export commands. |
| Archive controller/Common Writer | Obtain a fresh strict snapshot and enforce scope, revision and local-file protections. Reject Current previews. |

The Current selector requires neither a Vault nor enabled background monitoring. It is active only while the eligible selector is visible. Closing it releases its own lease; another open Current surface and an enabled monitor retain their independent subscriptions. The popup remains a compact launcher for the side-panel selector.

## Preview contract

`readCurrent(item, expectedAccountId)` is exposed as `CAE_GET_CURRENT_CHAT`; archival reads remain `getChat` / `CAE_GET_CHAT`. Both consume common normalized conversations. A preview adds:

```js
current: {
  status: 'pending' | 'streaming' | 'complete',
  readOnly: true,
  branchSource: 'provider' | 'pending_chain'
},
transient: boolean
```

Completeness is factual, not inferred from UI state. Completed text can have `completeness.conversation:true` while resource coverage is incomplete. A preview is always read-only, including a complete response. The Common Writer rejects it before a file/index/transaction mutation. Selection export re-reads the archival path and revalidates binding, branch and selected content.

Claude can return a new conversation with a human message but no `current_leaf_message_uuid`. The Current decoder permits only a uniquely connected, validated pending path; ambiguous branches, cycles, duplicate IDs and missing ancestors fail closed. It can display an empty verified new chat as waiting. A confirmed active branch can be extended by a uniquely validated pending child. Strict archival decoding is unchanged. The lightweight read avoids list, project and Wiggle catalog fan-out.

ChatGPT Current requires the exact conversation identity and provider-published active node; it does not use a speculative leaf fallback for this route. Its HTTP read explicitly bypasses browser caching. Workspace/current-route checks run before and after provider reads.

## Timing and events

Idle eligible views refresh every 15 seconds. Changed pending/streaming content opens a bounded two-minute follow-up window with a three-second cadence. An unchanged stuck response eventually returns to idle cadence. Activity requests a read after a 300 ms debounce, with at least one second between automatic read starts. A signal arriving during an in-flight read requests one follow-up; it does not create overlapping reads.

Claude request start/completion/failure are metadata hints on the observed completion POST. A completed HTTP request is not proof of a completed answer: the controller rereads the API, and follows a completion for a bounded interval to accommodate API visibility lag. ChatGPT continues to supply local page observations. Both retain periodic fallback. No token-by-token SSE mirror is implemented.

Current observation leases expire after 45 seconds and renew every 15 seconds while the view is eligible. They contain only subscriber identity and tab/provider binding and grant no archive authority. A hidden/inactive view stops reads and releases its lease. A stale account, conversation, tab, provider or context epoch cannot apply a late result. UI errors preserve existing selection; HTTP 429 enforces at least five minutes or a longer reported retry delay, and hiding/reopening the same scope does not clear that deadline.

## Boundaries

Current freshness and Vault capture latency are distinct. Background polling retains its two-minute default interval, one-minute revision settlement, per-capture yield and durable retry state. Activity may advance a verification within those bounds. It cannot enroll a chat, override a local edit, select a Vault, prove deletion, or make an incomplete response writable.

Native artifacts/canvas are outside this revision. Their observed Frame edits can advance independently of a conversation or its original file catalog, so they require separate document revision/provenance modeling and verified component capture.
