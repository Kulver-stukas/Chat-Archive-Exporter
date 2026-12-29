# Manual export, local reuse and scheduled acquisition

Revision 2 · 29 December 2026 · Decision [D22](../development/cae-transition/DECISIONS.md#d22) · Parent #71

W-88 at 7859622 is the reference. X-88 implements the first queue correction in C.3. The remaining steps are planned. The [resource rules](working-vault-v3-resources.md) apply throughout.

**Implemented boundary.** CAEManualQueue owns eligibility by lifecycle, overlap, admission and step selection. The worker still filters installed records before admission. Eight live and 32 open records including parked work bound the queue. Existing per-job limits still apply. Monitor lists pending work plus five recent outcomes per account. Both shells select a job by ID. Discard only applies to eligible failed downloads before browser handoff. An uncertain retry requires explicit confirmation. No automatic migration or second writer.

One executor yields between durable steps. A due regular step follows three short turns if ready, subject to cancellation and browser reconciliation. Read deadlines are 40 s per call and 150 s per attachment, with separate cleanup. Stop interrupts the owned read. A prepared subset may still be delivered. An explicit Stop during delivery targets the browser download. These bounds do not guarantee five-second latency during storage, provider backoff or an earlier running step. Combined storage accounting, phase timing, live interruption and restart qualification remain open. See [QA-0071](../development/cae-transition/QA-0071.md).

## 1. Stop one job from obstructing unrelated work · #82 #38 #34

**Evidence.** The reported .88 view was processing attachment 47 of 315. The preceding 46 yielded 14 prepared, zero skipped and 32 failed. Chat completion was still pending. A single view cannot establish elapsed time, an HTTP status, a failure streak, timer suspension or the build suffix. See the [W-88 controls](../development/cae-transition/EVIDENCE.md#manual88).

**Installed route.** Use worker.js → lib/working-host.js → lib/manual-jobs.js. Update the common manual commands, status model, panel.js, ui/working-jobs.js, provider shell and widget consumers together. lib/archive-jobs.js, lib/sync.js and ui/snapshot-vault.js are outside this distribution. Do not restore their handlers. Only the worker decides admission. No adapter owns queue policy.

**Admission and durable state**

| Class | Examples | Rule |
|---|---|---|
| Runnable | queued, running, due retry | Select by scope, accepted selection and next step. One executor initially. |
| Waiting or reconciling | future retry, cooldown, missing tab or authorization, download starting or pending | Keep identity, deadline and overlap reservation. Consume no execution time while waiting. Reconcile browser handoff before any retry. |
| Parked | error, storage_error, download_failed, delivery_uncertain, typed_paused, backend_review, paused_attachments | No runnable slot or polling loop. Keep actionable evidence. Preserve uncertainty, typed operation and real writer fences. |
| Terminal | completed, completed_with_warnings, completed_not_saved, cancelled, failed | Retain history, release only the payload still owned by this job. |

- Filter with the existing working-only predicate first. Earlier jobs stay retained, unexecutable and untouched. The existing parkedSummary counts those records only. Keep those counts separate. Unknown states go to safe review.
- Serialize submit, retry, continue and conflicting controls. A repeated request ID returns its own result only for the same verified scope and intent. Normalize the complete conversation set before comparison. Reject intersections within provider and workspace, including a single chat inside a batch. A disjoint download can proceed during other downloads and during typed work without claiming the writer. No implicit replay of an uncertain or duplicate delivery. Require reconciliation or explicit user choice for the same target.
- Preserve typed publication serialization, writer coordination and root-bound recovery. A free download slot never clears a claim. Exclude parked rows from the existing eight-job capacity. Bound pending records, parked bytes, history and storage separately, with visible quota outcomes. Never silently evict recoverable work.
- Add scoped list and job-specific inspect, retry, cancel and restricted dismiss to CAE_ARCHIVE_JOB. Preserve the primary projection for older readers of cae.manual-status.v2. Project lifecycle, phase, wait reason, lane, last progress time, next deadline, counts and allowed actions. Read the full list from durable jobs. Guard against stale panels and provider switches. A status key overwritten by another job is not authority to stop it. Allow dismissal only after safe reconciliation and explicit disposal of eligible staged output. Typed or backend review must use its recovery service.
- Keep acceptance, preparation, browser handoff and completion distinct. Report pending, unavailable, skipped, failed, saved and unattempted separately. Record aggregate time by queue, provider, transfer, storage and delivery. Keep credentials, locators, file names, content and account identifiers out of diagnostic exports.

**Execution and recovery**

W-88 checks the slice budget between steps (4 steps or 22 s), uses a 1.4 s request gap and passes 150 s to connection lookup. An individual read can outlast a slice. Reuse the existing runtime, source ownership and deadlines. Prioritize cancellation, reconciliation and short jobs at durable boundaries. After three short slices let a due heavy job progress. Do not interrupt a commit. Instrument the longest non-yielding step. Target under 5 s for an unrelated text-only export on a controlled responsive fixture. Record queue wait and end-to-end time separately. A stuck read requires a bounded wait or independent local execution. A slice priority alone cannot guarantee this target.

Persist Stop, signal only the owning attempt, abort its read and settle outstanding RPCs. Then release in finally. Fence every completion by job, attempt, expected scope and cursor. Use an idle deadline and an independent total bound, testing 30–45 s for a stalled attachment. Never free a global running flag while the previous attempt can publish. Reconcile an existing browser download before deciding on partial output. No fresh provider calls after Stop.

Keep reservations, received bytes (including failed attempts), staged checksums, cancellation and cursor changes durable. Coalesce only reconstructible UI updates. Reuse a verified staged entry after interruption. Skip pacing and RPCs on local outcomes. Never drop scope checks at network or publication boundaries. A shared provider cooldown covers every remote call including metadata and retries. It must not stop inspection, cancellation, local composition, handoff drain or browser reconciliation.

Preserve verified background tab lookup after selection. Never substitute a different workspace or retarget Current. Revalidate a replacement tab before use. A lost tab waits at the same occurrence. Use checkpoints, event wakes and alarm recovery. No heartbeat lease, forced foreground or automatic tab policy changes. A port alone cannot guarantee worker residency. Measure natural suspension with debugging detached. Keep folder permission loss separate from source-tab loss.

## 2. Plan the download before acquiring originals · #83 #63 #65 #66

Expose a common export preflight and a short-lived, worker-owned plan. Current and Chats use the same resolver. Plan without a writer, attachment transfer or active job. Bind the plan to provider, account, workspace, root and generation if used, selection and branch, occurrences, format, resource policy, capability revision and expiry. Revalidate on submit and before each irreversible action. Replan on mismatch. Never silently increase the approved acquisition set. Cancel discards the plan.

| Mode | Input and network behavior |
|---|---|
| Vault only | User chooses an accessible saved revision from a local list. Read CSD and permitted originals with no live tab, session probe, metadata request, writer or network fallback. Missing content is explicit. |
| Vault first | Default proposal for attachments with a readable verified binding. Reuse exact evidence and request only missing or unproven versions. Count live dialogue requests separately. |
| Fresh | Direct export without a Vault, ordinary live text-only export, or explicit fresh choice. Bypass local positive and negative hints, never session, permission, exclusions, cooldown or safety limits. No implicit write-back. |

An explicit offline request always wins, including text only. A saved but inaccessible, changed or unreadable root requires a choice to reconnect, explicitly proceed live or cancel. No silent fallback. With no binding, keep the current direct workflow. Offline entry requires its own scoped saved-list command. Do not re-enable the old localArchive path or the old mixed ZIP queue.

Report selected prompts, visible reasoning sections and answers where known. Separate selected placements from distinct network originals, verified bytes, dated candidates, catalog-only, excluded and unavailable items. Count distinct fetches only where identity proves equivalence. A dated candidate needing a live check still counts as remote. Online planning may need a paced metadata call. If coverage is unknown, say so and require a bounded review before fetching. Reuse the observed snapshot or invalidate the plan. For large batches plan incrementally within one cumulative budget. No bypass by splitting into small chats.

Confirm at **25 or more** planned remote originals, or unknown demand. Offer proceed, offline when available, text only or cancel. Show the cooldown deadline. Text only may still require a live call. Retain existing file, transfer, staging and package limits even after confirmation. Zero attachment requests does not imply zero API calls.

**Evidence and reporting.** Resolve by verified scope, exact conversation revision, branch, selected occurrence and representation, then require version evidence or a qualified immutable contract, valid receipt, length and rehashed bytes. Hash equality allows physical sharing only. Mutable paths, names and provider IDs alone prove no revision. Never promote extracted text to an original. Reject stale, trashed, conflicting or corrupt records. Preserve separate placements even for identical bytes.

Extend the per-occurrence package report with source, observation time when dated, route, outcome and safe reason. Use provider_fresh, vault_verified, vault_dated_observation, fallback_from_vault_dated or unavailable. A dated fallback for a missing mutable item requires explicit acceptance, a qualified absence and an unambiguous historical binding. Never represent it as current. Never use it to hide a policy, identity, integrity or authorization failure. Preserve partial flags and omissions per conversation and batch.

**Repeated failures.** Park after ten consecutive definitive remote failures on distinct planned acquisitions. Count one final result per acquisition after permitted route handling. Reset on success or accepted fallback. Local skips do not increment the streak. Keep cooldown, authorization, loss of tab, cancellation, limits, invalid evidence and unresolved transport errors on their own paths. Persist the streak and next cursor. Offer finishPartial with complete accounting or continueAttachments from the next unresolved item with the breaker rearmed. Do not disable protection for the rest of a large job.

## 3. Share verified bytes and schedule missing work · #84 #53 #78

1. Keep delivery independent. A readable folder or an explicit download does not grant archival consent. Require an approved write-through policy for Vault-first originals and valid write access. Recheck exclusions, checked-only scope, Trash, identity, revision and original eligibility at enqueue and commit. No policy expansion, new subscription, Memory or synthetic complete chat from a partial selection.
2. Before releasing job payload, obtain independent durable ownership of verified bytes and evidence. Use an idempotent key for root, scope, revision, occurrence, representation and digest. Keep byte deduplication separate from placement identity. A separate store needs crash reconciliation across databases. Never assume a cross-database transaction. Start with a 128 MiB ceiling or less under quota pressure, finite retention and visible cleanup. Do not wait for a Vault writer to issue the ZIP. Record queued, skipped or failed handoff separately from committed.
3. Drain locally through the common writer. Validate the actual bound directory and rehash bytes. Reconcile receipts before retry and acknowledge only after verified publication. Busy or temporarily lost access can defer an already authorized record. A different root, revoked policy or conflict cannot redirect it. Missing parent evidence requires review. Do not pin abandoned bytes indefinitely. Coordinate with scheduled acquisition to avoid concurrent duplicate requests.
4. Share scoped, revision-specific negative observations only for confirmed absence. Retry candidates after 12 h, 24 h and then 7 days, subject to longer provider deadlines. New evidence or explicit fresh choice invalidates the hint. Keep transient transport backoff separate. Never cache expired URLs, 403, 429, missing authority, local filters or partial responses as missing originals. Absence neither deletes data nor broadens discovery.
5. Verify the existing chat priority (24 h, 3 recent to 1 maintenance, 200 maximum), rotating cursor and resource backoff before changing them. Test replanning during a nonempty queue. In working-catalog.js extend the existing token and cursor with bounded preference for newly observed changes (trial window 72 h). Keep inventory progress separate from byte acquisition. Isolate item failures with bounded retries and preserve historical progress. Stop the relevant scope on authority, writer, replica or inventory failure. Never skip a global fault as a bad file.

## 4. Optional signed transfer experiment · #69 #34

Disabled pending evidence of a remaining byte-transfer bottleneck after local reuse. Compare foreground, hidden tab and closed panel with the same byte corpus. Measure resolve time, streaming, encoding, memory, retries and end-to-end delivery. Require identical checksums, paths, reports and cancellation, no additional provider pressure and a repeatable gain. Keep content streaming if any condition fails.

- Leave authenticated resolution, same-origin authenticated fetches, native Markdown and unsupported cases with the adapter. The existing ChatGPT original policy already omits credentials on approved external reads and rejects redirects. Do not weaken it. An optional capability must bind one requested occurrence to one short-lived transfer. Never expose a generic URL fetch command.
- Treat a signed locator as a secret. Reject extension-wide runtime.sendMessage with a target string for this payload. It reaches other extension frames. Require a validated private route with verified sender document, scope and single-use attempt, preferably fetching within the receiving worker. No raw locator in UI, storage, diagnostics, reports or exceptions. No cookie, bearer token, custom auth header, referrer, cache, new host grant or offscreen heartbeat.
- Validate at resolution and use. Require GET, HTTPS, approved host and path, no embedded credentials or unexpected port, credentials omit, redirect error. Reject redirects before following. Require a readable full 200, no Content-Range, no partial, login or invalid representation. Stream within remaining limits and enforce comparable lengths, MIME, checksum, path and readback. Keep the stricter route cap (currently 8 MiB catalog representation or 25 MiB manual stream, 100 MiB total). Transfer bytes through bounded staging, never a Blob in a JSON runtime message.
- Allow one new resolution only for evidenced expiry. A bare 403 or 410 is insufficient. A generic fetch error cannot distinguish CORS from a blocked redirect. Permit one independent approved content read only for a qualified route limitation, before publication, with remaining budget and no weaker checks. Never retry around policy, integrity, cancellation or cooldown. Only the final qualified resource outcome affects the breaker. Abort the exact attempt, discard late data and erase temporary state. Start sequentially. Concurrency two needs separate evidence for ordering, memory, quota, Stop and source ownership.

Platform references reviewed 29 December 2026

- [Extension worker lifetime](https://developer.chrome.com/docs/extensions/develop/concepts/service-workers/lifecycle)
- [Runtime messaging](https://developer.chrome.com/docs/extensions/reference/api/runtime#method-sendMessage)
- [Offscreen reasons](https://developer.chrome.com/docs/extensions/reference/api/offscreen)
- [Cross-origin requests](https://developer.chrome.com/docs/extensions/develop/concepts/network-requests)
- [Redirect handling](https://developer.mozilla.org/en-US/docs/Web/API/Response/redirected)

## Acceptance by increment

| Owner | Controls and expected outcome |
|---|---|
| #82 | Two disjoint chats, overlap in a batch, retry race, eight parked rows, different accounts and stale panels. No duplicate acceptance, publication or browser delivery. Hung read stops without waiting for the old RPC timeout. A short job and the heavy cursor both advance. |
| #82 #38 | Interrupt between staging and cursor, after browser acceptance and before its ID checkpoint. Verify restart, explicit partial output, no extra provider calls on delivery retry, no empty idle alarm loop. Test both shells, widget and real background tabs. |
| #83 | Demand 0, 24, 25, unknown and 315. Test 300 verified + 15 missing versus 10 + 305. Cancel before transfer, change branch or root after review, refuse silent escalation. Offline at cooldown with zero provider calls. |
| #83 | Compare ten consecutive misses with interleaved successes and skips. Restart at nine. Continue without duplicate bytes or finish with 14 staged, 32 failed and 269 unattempted in a synthetic stopped replay. Verify report totals and ZIP CRC. |
| #84 | Busy writer, storage full, crash before and after receipt, expired handoff, repeated drain, permission loss, switched root, exclusion and Trash during wait. ZIP survives. Proven matching originals require zero further network requests. |
| #53 #78 | 1,000 historical chats plus five new changes and a large catalog. Inject a failing old item and a late new edit. Bound time to first recent save, prove progress of both cursors and no writes outside approved scope. |
| #69 | Compare stream and candidate on identical fixtures. Test invalid host, redirect, expired signature, denied access, 206, truncation, oversize, cancellation, late response, 429 and leak audit. No enablement on an ambiguous result. |

Use synthetic fixtures first. Do not spend remote QA quota on a 315-file live replay. QA-0071 follows the QA-0070 review.
