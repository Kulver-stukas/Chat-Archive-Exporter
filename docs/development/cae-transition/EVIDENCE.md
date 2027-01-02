# CAE · Evidence and limits

[Current work](STATUS.md) · [Inventory](INVENTORY.md) · [Decisions](DECISIONS.md) · [QA-0058 field protocol](QA-0058.md)

<a id="manual88"></a>

## Manual queue · 29 December 2026 · #82

Reported .88 snapshot, build suffix unknown. Attachment 47 of 315 was current, 46 processed, 14 prepared and 32 failed. This does not establish a hang, 32 consecutive failures, rate limiting or a common cause. No authenticated replay. Collect only counts by outcome, time since checkpoint, retry phase and scoped wait reason in a future controlled run.

**Synthetic controller check on W-88 at 7859622.** Load the packaged lib/manual-jobs.js into the [manual fixture](../../../tests/manual-fixtures.js) and select working queues. Submit one synthetic download, set its saved status, reload the fixture and controller, select working queues again and submit a different conversation with a fresh request ID in the same workspace. Use a fresh store per row. For the retained control remove the required capture contract. Verify the original status remains unchanged.

| First record | Second request observed | Interpretation |
|---|---|---|
| error, storage_error, download_failed, delivery_uncertain | Rejected in all four cases | Shared admission includes nonterminal work even when automatic progression is blocked. |
| queued | Rejected | Current admission serializes the entire workspace. |
| completed, cancelled | Accepted in both cases | Terminal history does not obstruct admission. |
| Earlier shape without capture contract | Accepted | Working-only filtering is effective in this control. |

Eight fixture cases. These are seeded states and a simulated controller restart, not natural browser suspension, a provider test or QA-0070 results. The fixture exercises submit directly. Separate tests must cover worker dispatch and live UI. The [design](../../specifications/manual-export.md) specifies the changed expectations.

**Static checks on the same package.** Manual attachment recovery reads the job entry and verifies its digest. It does not resolve the Working Vault index. Local catalog-only rejection can occur before transport. The normal download path already searches verified background tabs. The typed Current observation check belongs to a different phase. Chat selection already interleaves recent and maintenance items. Catalog continuation already keeps a token and cursor. External ChatGPT reads already use credential omission and redirect rejection. None of these observations proves live latency, unattended access or remote file availability.

## U-88 · startup qualification · 29 December 2026

[C.3 startup](../../../tests/c3-startup.test.js) seeds six earlier or malformed rows for each provider, including a completed row with a handle. It races alarms with startup, forces a failed clear, checks scoped retention and proves an independent typed save completes after restart. [Queue recovery](../../../tests/c1-queue.test.js) exercises interrupted publication and receipt replay with the new filter. [Chat scheduling](../../../tests/c2-monitor.test.js) retains a previous subscription and a running snapshot without letting them block v3. [Packaged startup](../../../tests/c3-startup-browser.js) runs inside the disposable Chromium profile used by package verification. These checks do not establish persistent browser grants on a user's profile.

QA-0068 remains assigned to T-88. Do not substitute U-88 or infer any field result from the automated tests.

## QA-0067 · S-88 · 29 December 2026

Nine cases and 19 events, E01–E19. 6 PASS, 0 FAIL, 1 BLOCKED, 2 NOT TESTED. Structural audit passed. Edge 159.0.4402.78 completed S01, S02, S03 and S00. At 44 s of disk observation with an extension page open, two selected originals produced two verified placements and two blobs. The other 47 records were filtered. No B or unexpected bytes were reported. S04 and S05 were skipped because a persistent grant was not established. Initialization showed no browser permission chooser. This does not establish the grant lifetime.

Chrome 159.0.8154.112 completed C01 and C00 with partial catalog coverage. C02 E16 confirmed a single Apply from catalog to chat. E17 confirmed Pause, zero alarms and a visible Resume button. No Resume transition was observed before shutdown. Keep C02 BLOCKED and follow up in U02. Both stands ended with no active subscriptions, no alarms and zero reserve delta.

## QA-0066B · R-88 · Edge · 28 December 2026

Four rows, E01–E10. 2 PASS, 0 FAIL, 2 BLOCKED, 0 NOT TESTED. R01 confirms the Q01 correction with two of 49 records. Cancel left zero blobs. A second preview and confirmation enabled the saved list of two. R00 confirmed shutdown without further approval and zero alarms on reopening. The structural audit passed.

R02/R03 remain blocked. With only Allow reported, the closed-page observation recorded zero blobs over 480 s and no reserve change. Reopening showed VAULT_PERMISSION_REQUIRED. This is consistent with loss of session access. The exact time of loss, worker idle, wake and a second completed scan are unverified. [QA-0067](QA-0067.md) separates those observations from the scope test.

## QA-0066A · Q-88 · Edge · 28 December 2026

Six rows and nine events. 1 PASS, 1 FAIL, 2 BLOCKED, 2 NOT TESTED. E03 verified the metadata scan (49 records and 8 project sources). E04 showed two chosen, two eligible and zero excluded. E05 showed no confirmation on Apply. The draft remained checked while the subscription still had originals off and zero blobs. Q02 and Q03 were blocked. Q00 passed with no remaining alarms or reserve writes. No repeat of Q04/Q05 was attempted.

Code review confirms the ChatGPT path omitted the preview and approval token. POLICY_CHANGED follows from the worker guard and was not separately logged in E05. The earlier browser test confirmed Apply only for Claude. The ChatGPT test stopped at Discard. R-88 adds cancel and retry on the ChatGPT panel and options page with synthetic provider and worker responses. This does not establish a live transfer.

## QA-0066 · P-88 · 28 December 2026

20 rows, E01–E18. 5 PASS, 0 FAIL, 2 BLOCKED, 13 NOT TESTED. The structure and references passed audit. E06–E09 carry nonzero content warnings. Both setups reported a browser grant for every visit following CAE confirmation. Do not infer temporary permission continuity.

Edge G01 verified 49 records, 8 sources, no bytes. E05 proceeded despite an unsuccessful attempt to exclude 46 entries. No exclusions were stored. This violated the test precondition. G02 remains BLOCKED. E06 before reopening verified 13 links, 12 blobs, C project-only, B present and 11 unknown links. E07 after reopening reported 15 verified, 14 blobs, 13 unknown, one reuse, one failed and 32 remaining. REVIEW_REQUIRED does not identify the failing file or cause. The event shows unattended writing, with no independent sleep or wake proof. G03 was never reached. No evidence of bypass of a committed exclusion. Keep the old W local and isolated. No further enrollment on P-88.

Claude C01/C02 observed a partial catalog growing from 23 to 24 records and 12 to 13 sources at 114 s. Eligible count and blobs remained zero. Both shutdowns passed. No reserve writes reported.

## QA-0065 final · O-88

E01–E27 supersede the priority run below. 12 PASS, 0 FAIL, 7 BLOCKED and 5 NOT TESTED. E24 verified a ChatGPT project-only original. E25 reused a previous A blob. Claude converted PDF into extracted text. A metadata-only refusal does not prove stale-token rejection. ChatGPT rejected a stale choice across two pages. Root change and prompt branches remain open.

## QA-0065 priority run · O-88 · 28 December 2026

Matched 24 unique rows and 21 events. Preserve reported totals of 11 PASS, 0 FAIL, 5 BLOCKED and 8 NOT TESTED. All events have zero X delta and zero unlinked, unknown, other and uncommitted counters. Monitoring was off.

- ChatGPT / Edge 159.0.4402.78. O01–07 passed, O08–12 untested. 48 records, 7 project-only sources and zero observed Library/project aliases. E09 fetched B first, E13 fetched A. E14 verified a second A reference sharing bytes. Three current links, two blobs. All transfers used Library. Neither Project Sources transfer nor cross-surface exclusion is proven.
- Claude / Chrome 159.0.8154.112. O01–03 and O09 passed, O04–08 blocked, O10–12 untested. Partial inventory of 22 records and 11 sources. The test uploader refused PNG. The TXT control had no original. Restrict the next attempt to a single synthetic PDF until its representation is known.
- Neither O03 involved an extension restart. Exclusion persistence after restart is still open. [O-88 follow-up](QA-0065.md#follow-up) keeps this separate from the reported score.

P-88 [scheduler integration](../../../tests/c3-schedule.test.js) covers both provider profiles with simulated tabs, alarms, bindings and a shared v3 writer. Browser startup and field acceptance are independent.

## QA-0064 · M-88 · 28 December 2026

Reconciled 24 matrix rows and E01–E33 with the report. Preserve the submitted tally of 9 PASS, 1 FAIL, 2 BLOCKED and 12 NOT TESTED. X and protected roots unchanged. No private files, screenshots or provider transcripts in this checkout.

| Setup | PASS | FAIL | BLOCKED | NOT TESTED |
|---|---|---|---|---|
| ChatGPT / Edge 159.0.4402.78 | M01–02, M11 | M03 | M04 | 7 |
| Claude / Chrome 159.0.8154.112 | M01–05, M09 | — | M11 | 5 |

Claude M01–04 confirmed a natural wake with the UI closed. Two current links, prior links 2 → 4 and two blobs survived the updates. M09 in isolation confirmed B with uploads enabled and excluded C with uploads off. Preserve the transient zero-byte uncommitted observation and monitor_unknown on root switching for follow-up. No automatic repair assumed.

M05 (QA-0064A) passed for the reported final disk state. E10 recorded no claim. E11–12 recorded sameOperation=no and an explicit re-save. Two paths and three originals establish final recovery only. Neither original-job continuation nor stale claim removal has field proof. ChatGPT M11 verified the TXT. Claude M11 confirmed admission only. O-88 reports the browser download observation separately from file inspection.

Edge M03 saw worker prompt, offscreen released, T2 absent. M-88 actively passed a null handle for a non-granted worker observation. That command releases the holder. The initial source of permission loss is unresolved. O-88 probes an existing holder in this case without rebinding or granting anything. Test temporary and persistent choices independently. Screenshots of the Chrome permission choices do not establish the Edge choice.

O-88 [integration suite](../../../tests/c3-catalog.test.js) uses synthetic provider responses and an in-memory directory. It exercises metadata-only scans, explicit consent, policy invalidation, stale provider observations, length rejection, aliases, direct replay and cross-revision deduplication. [QA-0065](QA-0065.md) is pending.

## QA-0063 final · L-88 · 28 December 2026

Matched 24 rows and E01–E55. Final counts replace the preliminary counts. E19 has a revised note. Across the 55 events, unlinked, other, uncommitted, X and R deltas remained zero.

| Provider | PASS | FAIL | BLOCKED | NOT TESTED |
|---|---|---|---|---|
| ChatGPT / Edge 159 | 6 · L01–04, L06–07 | 0 | 2 · L09, L11 | 4 · L05, L08, L10, L12 |
| Claude / Chrome 159 | 7 · L01–04, L06–07, L10 | 2 · L05, L09 | 1 · L11 | 2 · L08, L12 |

Both providers preserved pause across restart and admitted N2 after the enrollment cutoff without taking N1 or excluded U. Claude L10 blocked writes across three prompt retries, then one Reconnect allowed T4-PROMPT to reach disk. The history still showed pending originals. L11 confirmed widget display and Pause/Resume with a single subscription. Upgrade coverage is blocked. A refused scan while another scan runs does not establish a second scheduler failure.

Claude E47 saved F1 with 3 unchecked and 0 verified or filtered. No direct link for the newly added B. E48 saved F2 and filtered all four uploads with uploads disabled. Historical blobs remained. L05 tests interrupted job recovery, M02–03 verify continuation of existing links, M09 tests acquisition of a new occurrence. No one result closes all three. A stale selection and an unavailable provider read require separate evidence. [Controlled monitor test](../../../tests/c2-monitor.test.js) covers a fresh upload, uploads off and a prior choice. No live cause inferred.

[Catalog integration](../../../tests/c3-catalog.test.js) covers scope, aliases, equal names, empty partial responses, unknown payload fields, permission changes, binding changes, version preservation and verified readback. Live N-88 provider coverage remains untested.

## QA-0063 first wave · L-88 · 28 December 2026

Matched the operator report, matrix of 24 rows and E01–E33. 8 PASS, 1 FAIL, 0 BLOCKED, 15 NOT TESTED. Zero unlinked, other, uncommitted, X and R deltas in every event. Counts are field observations. No raw provider or folder data is included.

- Both L01–L04 series passed the chat criteria. Tracked T advanced, excluded U and new N did not. With panel closed and debugger detached the worker slept, woke by alarm and wrote T2 before CAE reopened. Edge 159 ChatGPT interval 900 s, lag 887 ms. Chrome 159 Claude interval 120 s, lag 167 ms. Unchanged passes created no extra generation. The later ChatGPT WAIT_TAB occurred after these controls.
- ChatGPT showed 2 current links and 2 then 4 prior links. Claude showed ORIGINALS_PENDING, 0 current, 2 prior and 2 blobs. The historical bytes survived. The report cannot distinguish a changed branch selection stamp from a failed transfer. M-88 checks an exact verified predecessor before reacquisition. M02 and M03 require direct current links per file.
- Claude L05 failed after a rapid browser exit. Same operation, reconnect granted, 0/2 saved, queued busy without Retry and an empty maintenance claim. A crash between create and close is consistent with the file. The precise interruption instruction was not observed. This blocks the K10 conclusion. Preserve the original profiles.
- [Coordinator tests](../../../tests/c3-claim.test.js) simulate process loss, content and binding drift, contention and reordered local storage fields. [Integration](../../../tests/working-vault84.test.js) checks both providers, review, cancellation by missing consent, changed proof, three busy attempts and explicit Retry. [Monitor](../../../tests/c2-monitor.test.js) checks two successive Claude continuations with no repeat download, then exclusion. These controlled tests do not establish Windows restart behavior.

## C.2 · L-88 and QA-0062 field intake · 28 December 2026

Matched the K-88 report, 24 matrix rows, E62001–E62054 and operator notes. 16 PASS, 1 FAIL, 3 BLOCKED, 4 NOT TESTED. No reported X or R delta. Chrome and Edge observations are not interchangeable.

- ChatGPT on Edge passed K01–03 and K05–06. Upload quota prevented K04/K07/K08. K09–12 were not tested.
- Claude passed K01–09 in Chrome. K10 failed. The same operation resumed after reconnect and verified both paths. Only C was linked (1 verified, 2 unresolved). T failed again in that Chrome session and authorization was requested. Edge K11 preserved both generations with two current and two prior links. K12 preserved all 20 v2 files across the upgrade.
- The session selection participates in the archive policy stamp. Losing that selection can invalidate the pending work for T only. No proof establishes this as the sole field cause. L-88 persists the file projection. [Restart simulation](../../../tests/c1-integrated.test.js) preserves both selection and deselection across session loss. Repeat K10 in an independent folder.
- [Background integration](../../../tests/c2-monitor.test.js) uses controlled provider records, clocks, storage and handles. It checks both providers, disabled legacy alarms, Apply, tracked versus full, interrupted byte staging, re-entry, grant loss, retry, unchanged inventory, wrong folder and pause. [QA-0063](QA-0063.md) remains necessary. A verified disk update alone cannot establish natural worker idle, alarm origin or holder lifetime.

## C.1 · K-88 · 27 December 2026

The [runtime delta](../../../tests/fixtures/v0.2.2-c1-integrated-runtime.json) starts at J-88 c2c5e90. The initial implementation ce21201 passed both Actions jobs. The browser test uses a simulated ChatGPT account and handle to check ordinary button dispatch. The [integration suite](../../../tests/c1-integrated.test.js) uses controlled records for ChatGPT and Claude. Follow-up tests cover file deselection, stop and retry, permission recovery and isolation from the v2 repair path. See also [common recovery](../../../tests/common-vault-recovery.test.js).

[QA-0062](QA-0062.md) requires live disk checks. No results transferred from I-88 or earlier upload probes. Native permission lifetime, provider availability, real interruption and unattended monitoring remain unqualified.

## C.1 · QA-0061A complete and J-88 engineering checks · 27 December 2026

Source is the operator's five-row matrix for I-88 at d9d7fb9. Isolated Claude profile, Chrome 159.0.8154.112, temporary access, package 221/221 checked. No automation, CDP, DevTools, other extension windows, auto-close, monitoring or widget. Five PASS. X delta zero in every row.

| Check | Observation |
|---|---|
| P1 | Both folders connected during 60 seconds idle with the v3 controls collapsed. |
| P2 | Two T → U → T cycles, both roots connected after verification, no manual recovery. |
| P3 | OS focus return and Current → Chats → Current preserved the panel. No job started. |
| P4 | One deliberate close. The operator observed a reset at about 25 seconds. After 30 seconds the popup and then the reopened panel showed v2 confirmation required and v3 prompt. Panel, worker and persisted v3 handle all reported prompt for the same entry. One CAE confirmation and zero Chrome dialogs restored W only. |
| P5 | One verified Current path on W while R still required confirmation. Three files, zero blobs, zero original placements, two missing as expected for this command. No unlinked or uncommitted items. R and X empty. |

No spontaneous closure was observed here. The timing is a measurement in this run. It does not establish a browser timeout, explain every earlier closure, qualify ChatGPT or establish unattended writes. P5 proves isolated path publication. Ordinary saves must still account for eligible originals. Retain the earlier failure observations below.

J-88 starts from this I-88 revision. [Runtime changes](../../../tests/fixtures/v0.2.2-c1-unified-runtime.json) cover the shared access library and command dispatcher. The access and panel tests use simulated handles for both providers. They exercise prompt, denied, explicit grant, different roots with the same label, account and tab changes, stale selection and recovery. The browser regression uses the packaged layout with synthetic handles. J passed 260/260 Node suites and the table verifier. Both test and Store packages passed file, reference and CRC checks. No field result has been transferred to J. The full manual route and background subscriptions still use v2.

## C.1 · I-88 · Panel recovery · 27 December 2026

QA-0061 through E61033 supersedes the first 29 events. 8 PASS, 2 FAIL, 0 BLOCKED, 14 NOT TESTED. Both failures are Claude S02 on E and G. H restored automatically on all six same-document transitions with granted access. After deliberate closure for S03, all three probes showed prompt for the same entry. Reconnect restored access with one CAE confirmation and no reported browser window. This is one observation with CDP. Neither causation nor parity with v2 was measured. H S05 completed the single B+C job after closure, two paths, three verified originals, no unlinked or unexpected data, no X changes. S06 requires a deliberate Stop before completion, independent of any pause in S05.

QA-0060B through EB035 still reports 12 PASS, 0 FAIL, 2 BLOCKED, 10 NOT TESTED. EB033 confirmed two eligible ChatGPT files, EB034 lost context, and EB035 selected C alone. Preserve G B08 as reported with a qualification gap. H S05 is independent evidence. The test dialogue records two script-initiated closures, one before confirmation, and reuse of a cleared test root. Preserve the marker refusal. Do not reuse cleared folders. Separate these events from unexplained closures.

The ordinary export close preference, explicit Settings tab handoff, provider-bound document reload and collapse of a details element are distinct. No direct panel-close action exists in Working v3. The H restore hook required an expanded section. I checks the stored folder on verified context, focus, pageshow and visibility return. It requires worker read/write permission, matching saved entry, pinned marker and owner. The passive branch reads only local state. It neither requests permission nor reconnects a monitor. A stale response cannot enable a different context. A same-entry focus check preserves current selection. A denied or missing permission disables writes and offers explicit recovery. The keep-open checkbox survives a reload when the same sessionStorage survives. A new panel document may have a fresh session. The explicit Settings handoff and ordinary auto-close preference remain in force.

See [reviewed runtime delta](../../../tests/fixtures/v0.2.2-c1-panel-runtime.json) and [manual comparison](QA-0061A.md). Automated permission fixtures do not prove native grant duration. No claim of autonomous recovery after browser exit.

## C.1 · H-88 · Access recovery · 27 December 2026

Field reports supplied by QA. QA-0060A D A06 reconnected without an extra browser prompt. A10 preserved the same panel document for ChatGPT to ChatGPT, recreated it across providers and started disconnected. This does not prove grant continuity. E A11 and A12 completed path Stop/Retry at 12/12 and 15/15. These are separate from G originals.

QA-0060B G EB001–032 reports 12 PASS, 0 FAIL, 2 BLOCKED, 10 NOT TESTED. X delta zero in all 32 events. Edge ChatGPT B02–04 passed. Quota blocked B01 and B05. Chrome Claude TXT gave extracted text only. PNG B01–09 reported passed. B07 rejected stale selection. B09 verified four placements, three blobs, A twice, B and C once, no other, unlinked or uncommitted data. EB029 and EB030 show two individual transfers with an intermediate result. Combined B08 with a single confirmation and closure remains unverified. Preserve the submitted matrix. Request the missing experiment separately.

Claude EB021–023 recorded provider authorization, Stop, folder permission on Retry, then a warning with zero verified. EB027 verified a fresh job. A separate HTTP 200 cannot establish the original request's response or authorization. EB031 reports a reconnect after changing tabs. The G automatic permission message requires a non-granted query. G also invalidated the binding on tab or epoch change and restored only on section toggle. E already used this pattern. Neither older release regression nor browser revocation on every switch follows from these observations.

H rechecks a saved binding once per verified context in an expanded section. This new passive path skips monitor reconnect. No permission request, picker, prior selection or automatic original acquisition. Check v3 access compares the panel handle, its worker clone and the worker's saved handle after scope verification. This operation uses a temporary handle and does not open files or resume jobs. It cannot measure a job handle or prove write access by itself.

For queued v3 work a prompt on the accepted handle allows a granted workspace handle only with matching root ID and isSameEntry. The original job pin stays in place. Physical root, logical root, cancellation and checkpoint validation still run. A denied handle cannot take this route. No change to v2, scheduled capture, provider authentication, schema or host permissions. [Runtime delta](../../../tests/fixtures/v0.2.2-c1-access-runtime.json). Local fixtures exercise both providers with simulated handles, wrong folder, wrong ID, denial and recovery. [Native testing](QA-0061.md) remains outstanding.

## C.1 · G-88 · Selected original acquisition · 27 December 2026

Code 2ef699e2f5640c23a0c1d1849d632d7d1ae966af on 41671cbab546e1c58b5e555c0b74b642dfba1789. [Reviewed runtime delta](../../../tests/fixtures/v0.2.2-c1-acquire-runtime.json) covers six files. The [field assignment](QA-0060B.md) is separate from the pending E-88 run. No E results have been inferred.

### Admission and transfer

The panel lists eligible original uploads of an already saved provider path or up to 30 selected saved chats. The checklist starts empty. The worker reconstructs the offer on submission. A checked occurrence must match the same provider, account, logical root, conversation revision, leaf, message, variant, resource, file and representation. The accepted job also pins the physical directory. Stored choices narrow the list. Disabled uploads, invalid or stale session scope, excluded chats, selection and date rules, ambiguous occurrences and items with unknown or excessive size do not grant access. An existing direct attachment command cannot fetch a rejected original.

Each submission accepts up to ten checked originals of at most 16 MiB each and 64 MiB total declared content. Oversize or duplicate requests are rejected before acceptance. These limits exclude retry traffic and disk overhead. The queue verifies the existing conversation generation without republishing it. ChatGPT uses the attachment stream. Claude uses resourceRead. Both paths use adapter occurrence validation. No extracted text, generated preview or inherited alias substitutes for a newly verified direct original.

The queue checks policy and head again before a new provider read and after transfer. An IndexedDB blob is bound to the intent and occurrence and checked by SHA-256. Reuse that blob after interruption. Verify the binary and message link before advancing. The receipt transaction retires the byte checkpoints for that path. Changes to policy, the saved head or a provider occurrence can leave unchecked files. Monitor exposes completed_with_warnings and the incomplete count. Previously committed links remain intact. A change while a request is in flight cannot retract bytes already sent. Corrupt checkpoints require review. This design does not provide a transaction spanning the remote provider, the filesystem and IndexedDB.

### Results and next action

- Local Node 24 regression passed 258 suites. [Acquisition cases](../../../tests/c1-acquire.test.js) cover duplicate names, choice and exclusion priority, stale offers, category disablement, direct-command refusal, rules changed during transfer, staged corruption, retry without a second transfer, a changed head, identical bytes on two paths and admission limits.
- [Claude adapter fixture](../../../tests/claude-working-vault.test.js) checks changed-revision refusal, the real resourceRead path with synthetic API responses and independent byte readback. [Panel fixture](../../../tests/working-panel84.test.js) checks no initial selection, cancellation, one chosen occurrence and invalidation.
- [Chromium test](../../../tests/rev1215-v3-fsa-browser.py) closes the page after staging a synthetic original. A fresh page resumes from native IDB, verifies OPFS bytes and releases the stage without another provider read. No real provider session, native directory picker, OS lock or persistent permission claim.
- [QA reader](../../../tools/verify-qa0060b.js) checks committed generations, scoped placement references and SHA-256 locally on isolated test folders. It reports counters without paths or object identifiers. A single local hash does not prove that a provider preserved a file. Compare with the three supplied fixture bytes.
- #78 and #26 need native B01–B12 evidence. #79 needs ordinary selection, metadata, progress and older-job parity. The current operation requires saved paths. Automatic background acquisition, complete Library and project inventory, historic aliases, generated files and the ordinary Save to Vault switch remain outside this increment.

## C.1 · F-88 · Direct originals and test identity · 27 December 2026

Runtime 9203d34c0d0b7802bb55ae684b6293f654ad6e18 on 346a4261d561f730df46ce034fb6b0e6d042c9b1. Test packaging 89a84e2b1ca256397739c62f9143f8fe0802cdd3. The [reviewed delta](../../../tests/fixtures/v0.2.2-c1-originals-runtime.json) covers three runtime modules. The E-88 queue remains the reference for [QA-0060A](QA-0060A.md).

### QA-0060 supplement through E043

This table supersedes the 31-event count below. The original matrix and [protocol](QA-0060.md) keep their identities. Checked 102 distinct rows, 43 sequential events, matching referenced providers and builds, and zero X change in every event. E038, E041 and E042 also support M7. All attempts used ChatGPT, Chrome 159.0.8154.113 and an attached debugger. No field inference for E, F, Claude or unattended use.

| Build | PASS | FAIL | BLOCKED | NOT TESTED |
|---|---:|---:|---:|---:|
| A | 0 | 0 | 0 | 14 |
| B | 1 | 0 | 1 | 18 |
| C | 2 | 0 | 0 | 24 |
| D | 7 | 0 | 2 | 33 |
| Total | 10 | 0 | 3 | 89 |

- B E032–E033. At idle with both alarms absent, P0 stayed connected. T1 required confirmation. No P2 submission or R growth. This removes overlapping P1 as a necessary explanation for B. C previously saved its marker before reconnect. D E034–E035 confirms P1 again with 33 files, 9 MD and 59,272 bytes at idle. It does not repeat the earlier overlapping P2. Keep the D closure observation open.
- D E036–E038. Draft discard and Apply worked. The panel reported writer and holder grants. Offscreen access was recorded as unknown. E041–E043 confirm Pause, retained enrollment, Resume and re-enabled Check now. Cleanup left no alarm and five queued items. M7 confirms the panel transitions with these alarms. Widget parity and physical persistence after closure remain open.
- Keep the tester's row labels. Under the [original M criteria](QA-0059.md), M1 concurrent edits, M3 permission loss and reconnect while paused and M6 metadata-only changes still need evidence. The reported M3 marker is a tracked change, closer to M4/M5. The partial M2, D1 and U1 limits from the previous review remain.
- D E039–E040. The 30.438 s interval captured two metadata files (+1,169 bytes), no marker and a disabled Check now. E042 showed a queued state. No later marker readback was supplied. In lib/sync.js a busy writer or a stale claim can produce manual_export. lib/sync-policy.js takes the later of blocked_until and the writer retry time. panel.js also checks editability, enablement, activeWriter and the last complete scan's 60 s window. The status alone cannot identify the failing condition or prove a stuck job.
- #53 follow-up after the current comparison. In an isolated D run with an eligible tracked chat, observe the next scheduled attempt and the end of any displayed wait without toggling Pause. Record elapsed time, writer state, next retry, last complete scan, queue, button state and disk marker. Use unknown for unavailable values. If enabled, invoke Check now once and verify the stored marker, predecessor and X. Keep the no-debugger series separate. No lock override or forced API traffic.

### F-88 scope and verification

Both explicit selected-path actions use the same direct placement check after publication, unchanged readback or receipt recovery, before the durable acknowledgement. Bind the check to the receipt revision even if the head advances. Reuse the address and verification rules of explicit attachment placement. Check scoped identity, revision, leaf, element and variant, source, provider file and version, representation, relationship resolution, MIME, length and recomputed SHA-256 against the saved bytes. The hash proves local consistency only.

Store aggregate verified, missing and unchecked counts with each acknowledgement. Public progress includes counts without resource names. A missing direct link can coexist with an inherited view. Only requestable user originals exposed by the selected path inspector enter the count. Extracted text, generated output, local copies, aliases alone and unrelated paths cannot satisfy a direct original. Skip ambiguous or unsupported candidates. Review at most ten candidates, 16 MiB each and 64 MiB declared total per path. This bounds admitted content, not filesystem I/O. No inventory-wide scan, implicit acquisition or transfer to an ordinary root.

Corrupt evidence or interrupted review retains the stage and stops advancement. Resume verifies the same revision without recapture. Pre-F acknowledgements remain readable with unmeasured coverage. Ordinary saves, ZIP, background scheduling and release status are unchanged. #78 needs explicit scoped acquisition and exclusions, #26 and #79 need real permission recovery, earlier-job disposition and ordinary parity.

Local Node regression passed 257 suites. [Original checks](../../../tests/c1-originals.test.js) cover direct and missing evidence, invalid relationships and bytes, interrupted review, restart, old receipts, changed heads and oversize inputs. The Claude fixture distinguishes one upload from four other representations. The simulated 30-item run on each provider reloaded the controller between items and rejected 31. Browser coverage in [the OPFS test](../../../tests/rev1215-v3-fsa-browser.py) checks native queue acknowledgement with no eligible originals. Native user-picked folder and live attachment evidence remain outstanding.

Development ZIPs default to `0.2.2 rev.12.25 — F-88`. For a custom build use the same `--build-label` with package_extension.py and verify_package.py. The label identifies a build, not its source hash. Check the commit and package hash as well. The relabeled B, B3, C, D and E fixtures retain every extension byte outside manifest.json and all manifest fields except version_name. Do not substitute F for E or switch packages mid-run. Store and source manifests keep their existing names.

## C.1 · First increment · Durable Working Vault queue · 27 December 2026

Code 5c36174e340a797dbd2e5b4646d491e8bfc18870 on 36d09282d84a3f1509edc86300b49a5991b709ea. The [runtime delta](../../../tests/fixtures/v0.2.2-c1-queue-runtime.json) covers five files. Version .88 and source permissions are unchanged.

### Stage B exit

The [review register](b-exit.csv) joins all 37 [dispositions](dispositions.csv) to their previous controls, additional tests and [dependencies](retirement.csv). The B4 reference passed 254 local suites and both GitHub workflows. The B1–B4 tables below record the actual substitutions and remaining limitations. Eleven B1, eight B2, nine B3 and six B4 rows have a recorded boundary and a passing control. Each of R01–R12 and G01–G04 retains the reason for keeping the dependency, its replacement or invariant, an owner and a check before removal. RD-01 retains projection, LEG-01 retains legacy entry points pending replacement and EXT-01 leaves trial adapters isolated. Their baseline controls passed. They have no new Stage B implementation.

This meets the structural exit criterion. The review does not qualify live access, active monitoring, content parity, recovery or removal. #81 still blocks unattended acceptance. R02/R03 require comparable ordinary actions and verified results before removing either controller. Preserve the old accepted-work lane until each job is drained or quarantined on its own binding.

### QA-0060 · Preliminary field evidence

Matched all 102 original keys to the returned matrix. Each of 31 references resolves exactly once to the same build, provider, arm and case. The report, matrix and events agree on the following figures. Every attempt used ChatGPT, Chrome 159.0.8154.113 and CDP. X had no recorded growth. These counts preserve the tester's classifications.

| Installation | PASS | FAIL | BLOCKED | NOT TESTED |
|---|---:|---:|---:|---:|
| A | 0 | 0 | 0 | 14 |
| B | 1 | 0 | 1 | 18 |
| C | 2 | 0 | 0 | 24 |
| D | 4 | 0 | 5 | 33 |
| Total | 7 | 0 | 6 | 89 |

- KEEP P1 wrote 33 files including nine Markdown files on B, C and D. E004 records completion with the alarm still present. At E005–E008 C had reached idle before P2. Its marker was read back before reconnect. The reported total changed from 57729 to 72238 bytes, a difference of 14509. The reported +2077 has no matching whole-root baseline. Keep the content result and leave the byte attribution unresolved.
- At E012–E014 and E028–E030 P1 was running during the change and opening of T1. P2 acceptance on D and B is unknown. The combined final events establish no second marker. They do not establish the exact state at submission. A disabled or busy control, a refused request and a started task require different evidence.
- E015–E016 on D bound the observed access change to an interval of 1.133 s across closure of T1 and inspection of visible P0. No matched control left T1 open. Worker and offscreen access were unknown. The default autoClosePanel is true. keepPanelOpen is a document checkbox. ui/state.js checks both at acceptance. All measured P1 cases had KEEP enabled. No AUTO or tab-switch control establishes the cause of QA-0059. The reported reset and double confirmation remain observations pending reproduction.
- M2 only proves injection and removal. D1 checks visibility plus limited string checks on access diagnostics. U1 checks immediate disabling without a comparative dispatch count. These three recorded passes leave parts of the protocol open. M3 and M6 were blocked before their intended interventions. No P3, Claude, autonomous wake or full monitoring proof. [QA-0060A](QA-0060A.md) prioritizes sequential runs and an independent queue check. Keep the original matrix unchanged.

### Queue implementation and proof

Current already accepted a single typed task. Chats previously iterated in memory in lib/working-vault.js. Both Working Vault actions now submit to the same manual controller. The 1–30 ordered IDs, provider, workspace, root marker and physical identity are fixed at admission. Current requires the reviewed leaf. For Chats the active provider branch is observed on the first successful capture of each ID. Once staged, retries use those bytes. There is no promise that all chats are frozen at the same instant.

The worker processes one path per turn. A verified receipt, completed count, retirement of the staged blob and the next intent share one IndexedDB transaction between items. Final cleanup follows durable acknowledgement. Stop pauses the typed job, Retry resumes on its original handle. Enumeration for retention includes unprocessed items. Missing or changed roots, stale stages and mismatched receipt identities fail closed. No new scheduler or v2 fallback was introduced.

The local run passed 255 suites. tests/c1-queue.test.js covers both providers, duplicate and oversized selections, panel handle release, progress, pause, restart, interruption after publication, a wrong folder, local replay, three independent revision reads and unchanged Current. tests/working-vault84.test.js checks the real queued result before collection and recovery. tests/rev1215-v3-fsa-browser.py adds a two-item IndexedDB and OPFS readback per provider. Local fixtures and browser storage do not qualify native Windows grants.

Only the existing Working Vault actions changed. Ordinary Save to Vault and the independent ZIP route remain at B4. Attachments and project metadata are separate from the typed path receipt. Before switching ordinary actions, #26 and #79 must prove original-file and relationship parity, partial-selection safeguards, cold recovery, honest progress, permission recovery and handling of earlier jobs. No destructive retirement or release in this increment.

## B.4 · Maintenance, recovery and diagnostics · 27 December 2026

Runtime 3d4f8cb725e2f1e7f5d621b9d07dc9de08291e37 includes 1f20c5d on c60549a. [Reviewed changes](../../../tests/fixtures/v0.2.2-b4-runtime.json) cover 13 runtime files. Same .88 manifest and grants. No new storage mode, automatic repair, provider deletion or v2 retirement. See [QA-0060](QA-0060.md) for live checks.

### QA-0059 · returned evidence

Source set is the final report, 46 unique case/build/provider rows and 25 events, including the C repeat. A is 79b98a6, B is c37410c, C is 59ef84c. There is no B3 or B4 field result in this set. R sizes may be totals, so derive additional writes from event deltas and verification. Record unknowns separately.

| Build | PASS | FAIL | BLOCKED | NOT TESTED |
|---|---:|---:|---:|---:|
| A | 2 | 0 | 2 | 6 |
| B | 10 | 0 | 0 | 6 |
| C | 3 | 0 | 15 | 2 |
| Total | 15 | 0 | 17 | 14 |

- The six B repeats Q06–Q08 pass on both providers. Q07 mixed ZIP sizes are 3992 and 4661 bytes, with a separate Claude ZIP of 2381 bytes. The result rules out a universal B1 failure. A and B show ChatGPT access in a new panel on .113. The B P2 event at 21:40:40 UTC precedes the full P1 save at 21:47:20. The early P1 events record badges. The log does not establish a matched post-write sequence in all controls.
- C saved ChatGPT on .112 (9204 bytes, 13 files, one Markdown) and .113 (63080 bytes, 37 files, nine Markdown). A matching size and file count alone cannot establish byte identity. P2 requested confirmation on both. On .112 a side panel and a manual alarm were reported. On .113 the panel target disappeared, the worker was active and no alarm was observed. An inactive Claude context on A and C also refused safely. X remained empty. No evidence establishes a deleted binding or an offscreen lifetime.
- Code comparison B1 to B2 leaves the accepted-export close condition unchanged. In ui/state.js, acceptedExport depends on surface, keepOpen and autoClose. panel.js calls it on acceptance. Opening settings in ui/navigation.js can independently close the panel. A local prompt in vaultPresentation is insufficient to infer durable handle loss. Startup timing, permission lifetime and document changes remain possible. #81 requires ordered observations on matched KEEP and AUTO arms. Keep the access guard unchanged.
- M7 passes for both providers in the observed inactive state. M2 shows mount and removal only. M1–M6 remain blocked for both, plus Claude P1–P2 on A/C and ChatGPT P2 on C. All six P3 and eight A/B Q03/Q09 rows are untested. QA-0058 remains a separate record. No active or unattended acceptance follows from this result.

### Substitutions and residual work

| Register and earlier control | B4 boundary and exercised result | Open proof and owner |
|---|---|---|
| TR-01 · v029-trash-queue | ChatGPT validates fresh inventory, selection, registration and exact response ID before guarded local move. Deleted and unavailable yield different evidence. Claude checks active and archived coverage at review and submission. Partial project coverage stays separate. Duplicate or superseded selections fail. Reconciliation UI and workspace-snapshot tests pass. | #47 T1. Preserve cancelled move and restore, separate local purge. Keep v2 records until typed lifecycle replay in C3. |
| MT-01 · vault-maintenance-guard | CAEVaultAccess.maintenance accepts a writer, scope and epoch. Both UIs use it for claims and receipts. ChatGPT also submits plan, repair and lock cleanup. Recheck the stored root and consume a review before awaiting mutation. b4-maintenance exercises both writer substitutes, concurrent retry, root replacement and unlock on error. | #47 R1. Native cross-window replacement, writer exclusion and recovery. Keep R08 because the physical locks, registrations and packed receipts share the current writer. |
| MT-02 · rev128-service-journal | The UI consumes enable confirmation. Dispatch restricts the action and rejects unconfirmed enable. The journal keeps its existing policy and scheduler. Writer cleanup checks the binding inside the lock. Receipt reconciliation runs under guard and rechecks each page. | #47 R2. Interrupt real writes and verify exactly one reconciliation after restart. Replace the receipt format with its reader in C3. |
| MT-03 · replica-directory | Inventory, replica checks and retention review return deletionAuthorized=false. Exact restore needs a confirmed file and privileged worker admission. working-vault84 verifies both providers, denied and repeated restore, byte recovery and the reopened revision. | #26 R3. Real cold restart, wrong backup and conflicting physical replicas. Keep v3 inspection distinct from destructive commands. |
| DG-01 · provider-diagnostics | Privileged writer tracing requires both settings. Developer controls reject hidden clicks. Recheck mode around detailed collection and project structural events again at download. Ordinary support remains aggregate. Redaction and opt-in tests pass. Technical job files and content ZIPs can still carry private data. | #46 #47 D1. Check mixed contexts, wording and delivery errors with Developer mode off. Never share raw diagnostic exports. |
| V3-01 · working-vault84 | ui/tools-service.js keeps one dispatcher per host. Current, Chats, Library, Configuration, Vault settings, Sync and Activity mirror registered actions. The first guard incorrectly rejected the two readable formats. working-panel84 now checks distinct md and html registrations and repeat attachment. | #79 U1. Compare ordinary and mirrored clicks in real surfaces. Replace placements with ordinary commands individually in C1–C3. |

### Reproduction

Local rerun with Node 24.24.0 and four concurrent processes passed all 254 suites, zero failures and zero timeouts. Run the Node suites sequentially with python3 tools/run_regression.py --timeout 240. Build both packages with tools/package_extension.py and tools/package_store.py. Pass both paths to tools/verify_package.py and repeat with --smoke in Chromium. The package probe rejects a replaced root and approval replay and removes a synthetic private field. The initial reconciliation fixture omitted the extracted command and now uses the real module. Initial browser and Node failures in the readable dispatcher prompted the format correction above. See the handoff for run IDs, final counts and checksums. Mock, OPFS and package checks do not qualify Chrome temporary grants, live providers or idle wake.

## B.3 · Provider observations and storage · 27 December 2026

Runtime f598608cb9c733ae30c00c201f7c1435b2f61983 on 2989525. The [reviewed runtime delta](../../../tests/fixtures/v0.2.2-b3-runtime.json) covers 18 files. No manifest, permission, provider list, lock format or UI feature change. The [QA-0059 protocol](QA-0059.md) and the original three field builds remain unchanged. No field evidence for B3 is claimed.

### Results against the inventory

The first control in each row comes from the [frozen register](dispositions.csv). Test names below refer to Node suites. The field and retirement checks remain open.

| Group | Prior control | B3 implementation and result | Remaining proof |
|---|---|---|---|
| CUR-05 | rev12112-capture-fidelity | Keep provider decoding and CSD observations. The shared archive port projects compatibility Markdown using the supplied renderer. Manual jobs and the v1 importer call it. Fidelity and manual-worker-routes passed. | C1 compare selected path, image-only content, DIL and summaries across live downloads and cold reads. Keep private context and siblings out. |
| ACC-03 | writer-claim-recovery | Common Vault constructs and caches the registered Claude writer. UI job commands resolve an injected writer after scope checks. The B3 test also substitutes the writer for both providers. A foreign account fails before injection, a different writer identity fails before mutation, and a verified pause reaches only the intended writer. rev12124-writer-admission and b3-boundaries passed. | R03/R08. Keep root checks, physical exclusion, journal and stale claims through native recovery. Registration alone confers no grant. |
| LIB-01 | library-links-provenance | Catalog separates local status from provider rows. Equal names with different IDs stay separate. Conflicting aliases are unverified and unavailable for transfer. b3-boundaries and shared-archive-ui passed. | R06. Provider, chat, project, Space and Library membership still need independent live and offline verification. |
| LIB-02 | library-job-recovery | Snapshot admission checks all selected rows. The catalog checks response identity, size and representation. The short commit guard rechecks current inventory before placement. Existing transfer budget, local edit checks and receipt recovery remain. source-transfer and vault-source-recovery passed. | R06/R12. Preserve earlier originals through interruption. Verify generated images separately from uploads. No v2 layout replacement. |
| LIB-03 | claude-working-vault | The provider checks the requested Frame in history and the fetched version. Before a new binary is published, append now verifies returned version, file ID, occurrence and type. The extended test rejected four mismatches with no orphan bytes and accepted direct and inherited reads. | C3. A missing exact publication stays unavailable. Verify live mutable outputs and two revisions across a rename. |
| CFG-01 | configuration-inventory | Separate saved and live readers. The saved-only branch has no API fallback. Late responses are discarded. Model validation precedes UI replacement. b3-boundaries, configuration-reader-rc4 and configuration-scope-switch passed. | R07/R11. Compare ordinary offline view, history selection and copies across providers. A missing schedule remains unavailable. |
| CFG-02 | configuration81 | Origin, structured identity digest and sections now participate in equality. b3-boundaries exercised clear, repeat, provider versus indexed input and wrong account. P2 replay below. | R07/R10. Preserve full typed configuration before removing the indexed import. No Memory collection. |
| CFG-03 | library-source-dedup-integrity | ChatGPT context observation checks project ownership and duplicates. The manual job fixes selected IDs before registration and schedules source bytes only for that selection or the full workspace. Same-name projects and foreign source IDs exercised in b3-boundaries. | R06/R07. Verify pasted text and exact original hashes, missing sources and same-name projects on live inputs. |
| V3-02 | vault-batch85 | The worker delegates batch admission and status to a scoped controller. Placement counts require a matching receipt. b3-boundaries covers limits, invalid receipts and partial settlement. P4 replay below. | C3. Preserve direct and inherited associations, interruption handling and independent readback before removing the status wire. |

### Controlled comparisons

**Configuration P2.** Replayed the [A3 inputs](a3/config-probe.cjs) through liveConfig with synthetic provider responses and isolated directories. The B3 probe reverses each changed field separately. It checks the verified revision, source, partial coverage, rendered sections and history. All 14 observations passed. Each model still has four sections.

| Single change | A3 on .88 | B3 | B3 after reverting the field |
|---|---|---|---|
| ChatGPT source name | unchanged | saved | saved |
| Claude Skill ID, same display name | unchanged | saved | saved |
| Claude Skill update time | unchanged | saved | saved |
| Project instructions, both providers | saved | saved | saved |
| Identical repeat, both providers | unchanged | unchanged | — |

Final history lengths were five on ChatGPT and seven on Claude. The comparison stores a digest of selected identity fields in metadata when present. The rendered text still omits some identity fields. A digest can detect a change but cannot recover the source, prove delivery or reproduce a Skill. A first comparison with an older record lacking the digest can save one additional generation. Previously committed records are untouched.

**Uploads P4.** The six rows from the unchanged [batch probe](a3/batch-probe.cjs) matched the [A3 results](a3/batch-results.csv) byte for byte. With eleven eligible items, the first pass saved ten and retained one pending. The next pass skipped ten, saved one and verified eleven placements using eleven total reads. A file over 16 MiB remained pending on the second pass. The restored-size control used an independent fixture. A settled job with pending work remains partial.

### Verification

- Initial local run of the 252 existing suites passed. The final targeted run included 26 suites, the new B3 suite among them, plus the layered runtime hash check. All JavaScript syntax checks passed. The local handoff contains both probe outputs, the adapted P2 script and the patch against B2.
- GitHub run 52011617540 passed 253 of 253 suites on the B3 runtime, verified both package lists and started both MV3 packages in Chromium. Both passed writer identity, conflicting aliases, passive configuration and panel-to-worker batch status checks. Browser workflow 52011617309 passed. These use test data and do not establish native Windows field parity.
- Reproduce with Node 24 and Python 3 using the regression and packaging commands in B1 below. For the targeted checks run `node tests/b3-boundaries.test.js`, `node tests/claude-working-vault.test.js` and `node docs/development/cae-transition/a3/batch-probe.cjs`. The original A3 configuration script contains historical expectations. Use the B3 replay from the handoff for the changed outcomes.
- Keep #47, #54, #78, #79 and #81 open. Review QA-0059 before selecting additional field work. B4 covers maintenance, restoration, diagnostics and command control.

## B.2 · Monitoring, access and widget · 26 December 2026

Runtime 59ef84c1277c5a308a8b8e1e23ccb7fe08f675a9 on a81f324. The [B2 delta](../../../tests/fixtures/v0.2.2-b2-runtime.json) pins 15 runtime files against B1. Reconstruct B1 and the .88 reference hashes in that order. Manifest, permissions, adapter acquisition, writer format, package version and feature set are unchanged.

**Policy.** Settings and Chats send intents through the extension UI to the worker. The controller serializes mutations for a provider and account. Restriction edits also take a Web Lock, read the current rule, compare the relevant fields with the user's snapshot, reduce the intent on the current value and verify readback. Intervals and filter fields are independent groups. A stale change to the same group returns POLICY_CHANGED. Apply checks enabled lanes and saved desired values before committing. A partially applied chat and metadata change retains its per-lane outcome. This is no guarantee of atomic publication to disk.

**Scheduling.** The host registers ordinary and development ports and dispatches startup and alarm events with isolated outcomes. Existing provider signals and polling keep their authority. A tracked command requires an explicit start. Reconnect checks eligibility. Working checkpoints and alarm identities stay separate because merging them here would require changing discovery and persistence. G04 has automated interleaving coverage. Keep [R04/R05](retirement.csv) until C2 demonstrates the replacement invariants. Retain existing metadata and original jobs and the v2 dependencies at their boundaries.

| Group | Existing control | B2 result and test | Missing observation |
|---|---|---|---|
| UI-02 | activity-hub, ui-worker | Widget dismiss stays in the document. Open uses the sender tab and window. ui-worker rejects bad modes and subframes. A generation check drops late UI results. | M2 and M7 on real tabs, including navigation |
| ACC-02 | offscreen-context, sync-access-lifecycle | b2-monitoring separates enabled, binding, worker, holder, retention, alarm and deadlines. Unknown facts stay unknown. | P1–P3 plus independent S1–S6 for #81 |
| MON-01 | monitoring-unit, sync-access-lifecycle | b2-monitoring interleaves independent edits in both orders across two controllers. Stale filter, interval and Apply rejected. Different account unaffected. | M1, M3 on real windows |
| MON-02 | sync-activity-signal, background-activity-scheduler | Retained hint validation and revision checks. background-contract and b2-monitoring exercise port routing. The ChatGPT alarm can be observed separately. | M4–M5 with live discovery and duplicate signals |
| MON-03 | background-monitor, monitor-offline-policy | Polling keeps its access and retry checks. Status reports the configured period. background84 exercises registered ports. | M3–M5 on Claude with a transient refusal |
| MON-04 | monitor-revision88 | background84 and b2-monitoring route tracked start, status and pause through the common host. Paused reconnect does not enable. | M4 tracked and full discovery, independent readback |
| MON-05 | library-inventory, monitoring-unit | Retain distinct metadata, project source and body commands. Apply runs lane changes through internal dispatch. b2-monitoring rejects Claude configuration cadence. | M6 metadata-only traffic and project-only change |
| MON-06 | durable-api-cooldown, background-monitor | b2-monitoring and ui-worker exercise scoped status, paused reconnect and access changes. Existing retry controls retained. | M5 and M7 passive observation, Check now and recovery |

### Verification

- Local Node 24.24.0 ran all 252 suites with a 240-second limit. 251 passed initially. The activity-hub worker fixture lacked the new working port factory. Adding an empty factory to that isolated test made the rerun pass without changing production behavior. All JavaScript syntax checks passed.
- Local package verification checked the exact 218 development and 183 Store files, CRC and 152 runtime references in each. The Store package is a test input. No upload to the Store. Reproduction commands are in the B1 section below. The additional packaged check calls the real worker from the panel with synthetic provider scopes. It requires two disjoint edits to survive and a stale overlapping edit to be rejected.
- CI 52003905183 passed 252 of 252 suites on the integrated revision, both package validations and both MV3 startups. Each package passed the B2 concurrency and stale edit check for both providers. The .57 to .58 upgrade check was inapplicable. Browser regression 52003905200 passed on Chromium with isolated test data.
- [QA-0059](QA-0059.md) is ready for the native comparison. No field results on C-88 yet. Keep #81 distinct from command admission and simulated offscreen tests.

## QA-0058 · Field results for B.1 · 26 December 2026

Source records are the operator's matrix, events and report. Counts use 38 unique case/build/provider rows. The 31 events are supporting observations with uneven coverage. They cannot stand in for the matrix. The supplied review reported no private data leaks. Only the aggregate and anonymized observations are published.

| Build and Chrome on Windows 11 | ChatGPT PASS / BLOCKED | Claude PASS / BLOCKED | PASS | FAIL | BLOCKED | NOT TESTED |
|---|---|---|---:|---:|---:|---:|
| A · 79b98a6 · 159.0.8154.112 | 7 / 2 | 8 / 2 | 15 | 0 | 4 | 0 |
| B · c37410c · 159.0.8154.113 | 4 / 5 | 5 / 5 | 9 | 0 | 10 | 0 |
| Total | 11 / 7 | 13 / 7 | 24 | 0 | 14 | 0 |

- Nine of 19 pairs passed on both builds. Q01 covered popup, panel, Settings and provider changes. Q02 confirmed fresh Current data with monitoring off. ChatGPT needed Refresh on both builds. Claude on B needed a recheck after transient unavailability. Q04 delivered two Markdown entries and a report without a Vault, CRC valid. No paired byte comparison on identical live inputs. Q05 observed USER_CANCELED and a successful repeat. Save As cancellation remains unverified. Q10 on Claude rejected 31 and started 30 on both builds. The operator then stopped the job. The previous status text briefly remained visible on both builds.
- Six pairs passed only on A. Q06 checked full save and partial selection. Q07 verified save, provider deletion, Tools reconciliation, Trash, local restore and mixed delivery with a live chat. ChatGPT delivered 3,803 bytes with four entries and two Markdown files. Claude delivered 4,555 bytes with two Markdown files and a separate 2,277-byte local ZIP. CRC checks passed. Q08 continued writing after panel closure and stopped a separate 12-chat batch in flight on both providers. Missing-item injection and selective retry remain unverified.
- On B a new panel with temporary folder access reported “confirmation required here”. No bytes were written to either folder. This supports safe refusal. Six Q06–Q08 rows remain blocked. Machine, profile and browser patch differed. Reproduce with a matched control before attributing the cause.
- Four pairs remained blocked on both builds. Q03 lacks file-only SHA-256 and changed-branch proof. Q09 lacks restart during an active job and an OS-level folder lock. The unused alternate folder stayed empty. The [follow-up](QA-0059.md) targets these eight rows and the six above. QA-0058 does not qualify unattended access or B2.

## B.1 · Current and Chats · 26 December 2026

**Implementation** c37410c9d7795cd1f8c43679fed4832b4fc9ed4e on A.4 at 7a7251a. Frozen .88 runtime 79b98a6. The B1 fixture records eight changed runtime files and one addition. Manifest, permissions, provider adapters, worker entry, queue formats, writer and output formatter are unchanged. The old .88 hash chain is checked through the new delta. Earlier source line numbers in the inventory still refer to 79b98a6.

**Mechanism.** ChatGPT `exportChats`, shared-shell `submitDownload` and snapshot `submit` for Current and selected chats call `CAEManualCommands.submit`. The caller takes a synchronous copy of the intent before provider or storage awaits. The controller checks scope and view generation after each step. Storage receives a verification and pin request only for saved input or Vault output. The view supplies the user-gesture function. A partial download keeps the selected projection. A full save ignores download filters and can carry the selected leaf. The worker owns the accepted job and terminal state. UI cancel and retry refer to the job ID. Snapshot retry maps to the existing resume command.

**One difference under a race.** In .88 the shared snapshot view checked its folder before dispatch, then the worker independently looked up the registration. Between those steps an alternate root could become the accepted target. Ordinary Current and selected saves now stage an original handle under a random temporary key. The worker checks physical identity after provider verification and binds the verified directory under its own job ID. The view releases the temporary key after dispatch settles. A missing or foreign handle prevents admission. This is a code-level finding with an injected regression test. No production incident is inferred. A hard exit before cleanup may leave an unused transient entry. No job resumes from such an entry. Existing callers without the intent remain under R03 and R12. Do not remove the durable pins.

### Controls and remaining checks

Rows refer to the [A.4 dispositions](dispositions.csv) and [source ledger](a3/evidence.csv). Names denote Node suites under tests unless otherwise stated. All named local controls passed. The last column identifies the original field plan. See the paired outcomes above. No writer or recovery path was replaced.

| Group and earlier evidence | Existing control | B1 control or retained responsibility | QA-0058 |
|---|---|---|---|
| UI-01 · X1 | provider-navigation, rev121322-common-ui | Keep navigation intent and provider activation separate. All three packaged pages loaded the shared controller. | 01 real action and workspace switch |
| UI-03 · B4 S7 | worker-tab-recovery | Existing sender, tab and reinjection checks plus b1-manual-commands late account, tab, provider and epoch refusal | 01, 09 delayed replies |
| CUR-01 · X1 S6 | current-conversation, provider-current-ui | Preserve existing preview timer, lease and page disposal separately from accepted work | 02 live streaming and close |
| CUR-02 · S6 G1 C4 | manual-selection-jobs, manual-selection-output | b1-manual-commands freezes message IDs before awaits and rejects a changed branch. Worker still validates the capture. | 03 changed selection and file-only |
| CUR-03 · P1 X1 | manual-download, manual-user-canceled-save | Download admits without storage. Panel callback to worker restart keeps a single pending delivery until browser event. | 03–05 real handoff |
| CUR-04 · S6 B5 | current-vault-guard | Full path drops download filters. Existing partial overwrite guard stays. | 06 read back complete path and repeat |
| BAT-01 · C2 L2 S4 | selected-projects, rev105-local-export | Same eligibility function for both shells. Keep list and search views. Local evidence stays scoped, pending R11. | 04, 07 actual filters and unavailable copies |
| BAT-02 · P1 C4 | manual-selection-output, rev105-local-export | b1-manual-commands requires a bound read for mixed input. Claude download 30 admitted, 31 rejected. Two paired ZIPs below. | 04, 07, 10 real accounts |
| BAT-03 · B3 B4 | rev12124-writer-admission | Freeze selected order, ID and supplied revision. workspace-snapshot refuses a different physical folder and accepts the original. Worker retains per-item outcomes. | 08, 09 partial batch and retry |
| JOB-01 · B3 S7 | manual-recovery, manual-cancel-safety | b1-manual-commands routes retry by accepted job type. Existing checkpoints and provider/account checks survive restart. | 05, 08, 09 interruption after accept |
| ACC-01 · B4 B2 | common-vault-access | Gesture precedes asynchronous checks. Denial stops admission. Swapped handles fail. A detached download needs no grant. | 06, 07, 09 native grant and recovery |

### Results and reproduction

- GitHub Actions 51972069553 passed all 251 Node suites, syntax checks and package checks at c37410c. Development has 218 files and Store-format has 183. Each has 152 runtime references. Both ran in Chromium as unpacked MV3 extensions. The service worker and panel started. The packaged popup document, options and panel exercised both providers with synthetic ports. This checks the page script, not the toolbar gesture. The skipped .57-specific upgrade scenario is unrelated to .88.
- Browser workflow 51972069610 passed. The existing browser tests use fixture provider data and isolated storage. The physical Windows folder and live provider results remain unqualified.
- Local paired comparison called the actual ChatGPT and Claude batch UI functions from the .88 and B1 sources, with deterministic two-chat fixtures, the manual engine and offscreen ZIP formatter. No bound handle, root writes or live network. On each provider the two Markdown entries and export-report.json matched by path and SHA-256 across builds. Two prepared, zero failed per provider. Completeness remained unknown for both fixture chats. Browser status was download_pending. A separate simulated terminal event tested completion. Cross-provider negative control detected two changed entries. Same-file input was refused.
- Reproduce with `python3 tools/run_regression.py --timeout 240`, then the two package scripts and `python3 tools/verify_package.py --smoke development.zip store.zip` with Playwright Chromium installed. The local handoff includes the two-checkout probe. For native exports, `python3 tools/compare_manual_zip.py A.zip B.zip` checks case 04 without printing names or content. Examine semantic differences locally.

**Remaining B1 work.** #79 owns blocked field cases. Keep the R03/R11 dependencies until C1 and verify typed publication, interruption recovery and original-folder identity under #26. No field PASS for #81 follows from B1.

## A.4 · Review and reproducibility

On 26 December 2026 [the verifier](verify-inventory.py) joined 37 groups, 16 dependency decisions, 503 HTML occurrences, 179 selector/family groups, 314 call expressions and 33 working registrations. The seven mirror groups request 38 placements of 21 distinct actions. A call can have several consumers. Nested expressions may share a location. This is a frozen source map, not a reachability count.

On .88, 150 JavaScript files yielded 38 distinct old message names in the compatibility dispatcher. Of these, 21 had no other literal occurrence, 16 appeared elsewhere only in the worker and one also occurred in popup.js. The latter was CAE_MANUAL_QUICK. Worker admission lists do not establish that a message is sent. Computed names, older clients, alarms and pending work need separate checks before removal. Preserve the independent offscreen Blob commands, activity and access observations.

The 48 selected suites passed locally with Node 24.24.0. These were the union of operation and retirement controls plus job, policy, access, configuration, capture and contract checks. The earlier 78 and 250 totals overlap. No new live provider, physical directory, browser or Drive acceptance is claimed. The checks in the proof columns remain required on replacement code.

Run `python3 docs/development/cae-transition/verify-inventory.py --tests --output out-a4` on a full A.4 checkout with Python 3.11+ and Node 24, using a new output path. The CSVs expand the expression-to-operation, action-to-service and compatibility lookups. Use `--tables` instead of `--tests` for an offline documentation copy. Run the A.3 verifier separately to reproduce P2 and P4. Do not refresh historical expected results to accommodate future code changes.

The two local package builders and tools/verify_package.py passed before and after consolidation. Each development ZIP had 217 entries. Each Store ZIP had 182. Both profiles resolved 151 runtime references per check. Comparing extracted entry bytes showed changes only to README.md and TODO_v0.2.md in the development ZIP and none in the Store ZIP. This comparison excludes ZIP timestamps. No hosted workflow, browser launch or release took place.

## A.3 addendum

[Comparison and reproduction](a3/README.md) · [Claims](a3/claims.csv) · [Source and case register](a3/evidence.csv). The 78-suite subset and both probes ran locally on .88. P2 shows the limits of section-based configuration equality. P4 distinguishes settled and complete uploads. Neither changes earlier field verdicts. QA-0055 is carried forward from the summary below. [S1–S6](a3/access.md) are pending scenarios.

## A.2 addendum

[Isolated experiments](a2/PROBES.md) cover one holder failure and temporary exclusion of popup.js. Keep the 245/250 intentional fault result separate from the clean reference. Five tests hit the same source digest guard. Browser lifetime and live disk evidence are still open.

## Reproduction at the baseline

Local copy of 0.2.2.88 (79b98a6), Node v24.24.0. On 26 December 2026, `python3 tools/run_regression.py` ran all 250 native suites. **250 passed, 0 failed, 0 timed out.** See [suite outcomes](native-results.csv). This is the reference run before documentation changes. No new live provider, Chrome, Edge or Drive run is claimed. Prior field results below are scoped to the indicated build. A suite name is an executable starting point for regression, not proof of browser behavior.

The [static control list](entry-points.csv) counts every button, input, select, textarea and anchor in the three HTML files, including inactive elements and repeated controls. It also includes literal control registrations in ui/tools-service.js. A loop can produce more than one rendered action. The [provider table](provider-capabilities.csv) records features from providers/chatgpt/capabilities.js and providers/claude/capabilities.js. Native document types and acquisition details are additional declarations outside the 23 feature keys per provider. Review the full declaration before asserting coverage.

## Evidence by decision

| Source or run | What was observed | Carry forward |
|---|---|---|
| Project Sources · Аудит репозитория (.46) | Direct UI bindings and mixed controller responsibilities were already the weak boundary relative to CSD | UI-01, MT-01. Recount dependencies on .88 before extraction |
| Project Sources · Продолжение разработки (17 Dec) | Common monitoring through Storage Contract and separation of logical CSD from storage profile | MON-02–05. Integrate through ordinary commands |
| Project Sources · Диагностика сбоя Vault and Анализ проблем Vault | Writer permission, resident handle and worker state can disagree. Claim ownership matters independently | ACC-02/03. Correlate observations, do not infer a cause from one check |
| Project Sources · План дальнейших работ and Отчет по оценке QA | Keep user-authored configuration distinct from Memory. Reuse scoped tests when fixes are narrow | CFG-01. Do not repeat unrelated live tests |
| Модель фонового архивирования (20 Dec) and #53 | Prior manual save, current archive state and permission to collect future objects have distinct meanings | CUR-04, MON-01. Preserve restricted subscriptions, never enable by discovery |
| Neon UI discussion and modular UI specification (25 Dec) | Backend substitution, readable structured status, compact lists, Library and Configuration | B covers control boundaries. Post-C covers new presentation |
| QA-0039 (.72), QA-0044 (.77) | Working Vault development had isolated tests. S01–S10 cover policy, scopes, filtering and configuration. S12 live storage-error retry was unavailable. S13 exercised collections | Keep experimental results separate from ordinary v2. Preserve recovery test gaps and projection fixtures |
| QA-0047 (.80) → QA-0048 (.81) | Live Drive sibling conflict was missed. Follow-up H01 passed Drive H1–H5. H6 UI coverage was partial | MT-03. Retain actual two-replica test and independent root checks |
| RES-0022A, RES-0023A/B/C, QA-0048 E01 → QA-0049 B01 | Image-only and structured content can be lost. Claude mutable artifact history needs version evidence. Claude mixed-file ZIP failed in .81 and passed with 16 resources in .82 | CUR-03/05, LIB-03. Compare content and bytes, not just a successful download |
| QA-0052 P08 (.85) → QA-0053 P08 and QA-0053A H2 (.86) | Edge lost permission. Follow-up observed held handles and a Chrome paused restart with retained access | ACC-02. Different environments and grant types preclude generalizing to every closure |
| QA-0053A → QA-0054 and RES-0030A | Root ownership, original continuity and edited Readable destination required separate checks | #75 #76 #77. Preserve prior evidence and separate projection work |
| QA-0054A (.87) → QA-0055 (.88) | Earlier tracked update failed. Chrome passed R1–R5 for both providers. ChatGPT confirmed newer detail at +1095 and +1371 ms. Claude recovered after transient 403s. Exclusion survived manual save | MON-04. Edge 10 untested. No separate unchanged scan or full-history discovery proof |
| QA-0056, RES-0032 and HUM-0014 | Current-only experiment tested its limited contract | Reuse component tests. No extrapolation to Files, batch or background |
| QA-0057, QA-0057A, RES-0033A and HUM-0015A | Rev.1 processed queues with the access tab still open. Closing every extension page lost temporary permission | Preserve queue/exclusion tests. A visible access tab is not the required unattended condition |
| QA-0057B A1, rev.2 | 2 PASS, 3 FAIL, 9 BLOCKED, 2 conditional NOT TESTED. B1 preserved 15/15 and 36/36 with zero pending. B2 failed after closure. B3 ChatGPT had no observed offscreen document or new write. Claude blocked | #81. No mass rerun on rev.2. Require an actual eligible change and independent readback on the integrated path |

## Two contrasting code paths

- In .88 the ordinary Chats destination offers ZIP or Vault. In experimental rev.2 the browser worker gates chats.download on a writable root and its Chats view also gates loading. That regression is visible in code. Keep an independent download test with no grant and no root.
- The .88 Working Vault section includes a separate tracked subscription. In rev.2 monitor.mjs only reattaches a running subscription on reconnect. access.mjs tolerates a failed offscreen check. B2 and B3 must be distinguished. No sample establishes whether creation failed, never started or ended before observation.

## Qualification for C

Use dedicated test fixtures. With all CAE views closed, modify eligible A and excluded B and create C. Observe the archive before opening a UI. Under a restricted policy C must remain absent. Under explicit full eligibility C must appear. Confirm A really changed and B did not. Repeat an unchanged cycle. Cover both providers, both browsers, two independent scopes, scoped pause, restart, refusal, reconnect, cooldown and interrupted publication. Then start from a clean root without v2 and compare a known provider inventory, eligible originals, versions exposed by the provider, configuration and links. Record every unresolved object. Drive replicas require separate physical evidence. Projection tests follow C.

## 29 December 2026 · QA-0068 · T-88

7 PASS, 0 FAIL, 0 BLOCKED, 1 NOT TESTED. E01–E19 cover ChatGPT on Edge and Claude on Chrome. Library, Configuration, Tools and local Trash worked without v2. Local restore retained the original link. Claude Pause and Resume restored the alarm on an empty queue. T04 was optional and moves to QA-0069 V05. E02 already records one blob before E03 reaches two. This run alone cannot establish the zero baseline. Require a separate baseline in V02. S-88 S03 previously established 0 to 2 with an open page. These results do not qualify an upgrade or unattended permissions.

<a id="qa0069"></a>

## 29 December 2026 · QA-0069 · V-88

The reported matrix and 16 events pass the supplied structural audit. Preserve the original counts of 10 PASS, 0 FAIL, 0 BLOCKED and 1 NOT TESTED.

- Edge E01–E02 confirm two independent Markdown ZIP entries without a Vault and an empty catalog baseline (49 records, 8 source-only entries). E03 recorded an incomplete first Apply with VAULT_BUSY on the library after chat activation. E04 reached the target with a second Apply, one selected chat and two allowed links to two blobs. V03 demonstrates the end result only. A deterministic ordering test covers this interleaving.
- E05–E06 show safe waiting under prompt followed by one reconnect and an unchanged cycle. V06 was conditional and untested. E07–E09 reject an obsolete second Trash move, then restore once. E10 confirms shutdown.
- E11–E13 are Chrome upgrade observations despite the fixed Edge column in the original template. One old job stayed pending, no prior folder changes were observed and old alarms stopped. The local digest differed across E11 and E12. A cached earlier worker was observed, but attribution is unproven. E12 and E13 match, demonstrating stability after reload only. No second account or staged payload was exercised. Require a stable pre-update sample for the next transition.
- Claude E14–E16 show partial metadata, one chat, unchanged repeat and shutdown. Neither browser demonstrates persistent access after all extension pages close in this run.

<a id="qa0070"></a>

## QA-0070 · W-88 · 29 December 2026

Supplied matrix, report and twelve events passed the kit audit. Seven PASS, zero FAIL or BLOCKED, one NOT TESTED. All required cases passed.

- Edge ChatGPT W02 E03–E04. First joint Apply complete, both effective, neither busy. One selected chat, two approved files. T1=1, U1=0, chatPaths=1, current=blobs=2, A_library=C_projectOnly=1, B_all=0. W03 passive check unchanged. W00 off. W04 had no persistent grant after restart. No inference about unattended publication.
- Chrome Claude C01/C00 E07–E09. Replacement test account, partial inventory, chatPaths=chatGenerations=T1=2, no originals. No cross-account comparison or inference about duplicate content.
- Chrome P01 E10–E12. V-88 → W-88 → restart matched the original local comparison and held=2, pending=1, handles=1, staged=sessions=alarms=0 throughout. R unchanged. No evidence of redirected legacy work in this profile. X_delta=0 throughout the run.

## X-88 · Developer verification

Use tests/c3-manual-queue.test.js for parked admission, overlap, recovery, fairness, scoped actions, owned read interruption and late completion. Test selection and output suites exercise cancellation after durable preparation. tests/c3-queue-browser.js exercises scoped IPC and the picker on synthetic records in installed packages. These controls cannot prove the cause of failed originals or live download latency. Field results pending.

<a id="qa0071"></a>

## QA-0071 · X-88 · 30 December 2026

Reconciled the supplied report, matrix and E01–E29. Local audit passed. 11 PASS, 0 FAIL, 0 BLOCKED, 2 NOT TESTED. All P0 passed.

- X01/C01 · popup, panel and options. Both providers delivered Markdown for T and one checked T+U ZIP with two Markdown entries without a Vault.
- X02/C02 · synthetic parked failure allowed unrelated U once. Cancel dismissal and confirmation were distinct. X03 · ChatGPT overlap rejected, unrelated U waited 1631 ms and took 3174 ms overall alongside ten chats. A single observation sets no latency guarantee.
- X04 · Stop at 1/10 produced one marked partial ZIP with valid CRC. No further reads or automatic restart on reopen. Fresh U succeeded. This does not test uncertain browser handoff after a crash.
- X05/C03 · unchanged T and passive service checks preserved the tree. X00/C00 · no active backlog, alarms or reserve writes. P01 · W → X → restart preserved the measured local footprint, counts and R (E27–E29).
- X06 skipped for quota, earlier W02 evidence retained. X07 skipped after Edge returned to prompt. No inference of persistent permission (#81).

## C4-Y88 · development evidence

Reviewed A.3 selectors, B exit dependencies, Standalone Strategy, prior Claude selection findings, QA history and Issues against the register. Local Node regression inventory 270/270 including affected reruns after updating four test harnesses for injected ports. C4 checks cover action ownership, scope changes and injected reads. Both package projections have static checks for script order and forbidden dependencies. The browser smoke test and field protocols have distinct scopes. No Y field result is recorded here.

C4-FIXTURE · The first browser workflow on 219c7c5 failed during setup of the capability report fixture. Its synthetic DOM injected Tools without the extracted workspace module. The Vault dialog fixture had the same dependency. Load the shared contract and controller explicitly and exercise the public attach entry in the browser and Node fixtures. Keep activation, picker, reconnect and provider assertions. The installed runtime is unchanged.

C4-REPORT · 41d34d0 migrated the Vault fixtures but still stopped in capability-report-browser.py. Include all four page modules in this earlier fixture too. The capability report retains its provider, redaction and passive inspection assertions. No change to either installed package.

<a id="qa0072"></a>

## QA-0072 A–D · Y-88 at 9f00704 · 30 December 2026

Matrix and E01–E33 checked against the supplied narrative. Offline audit passed. 17/17 required P0 passed, zero failed or blocked, 12 optional P1 not run. Use CSV event IDs when prose differs. Keep the original three reports in the local evidence bundle only.

- G-E05 and C-E22 reproduced all four empty Vault filters with T present and U absent. D03 verified saved pages and reversible local Trash. ChatGPT selective original transfer and Claude partial inventory have distinct coverage. No Claude original claim from extracted text.
- E11–E12 and E27–E28 · both interrupted batches continued under the same identity after explicit reconnection. T1 and V1 present once, U1 absent, two paths and two generations. This is not proof of persistent permission or unattended cold wake.
- E16 and E32 · Pause/Resume alarms changed correctly. Edge had stale UI at 2500 ms. Chrome needed a tab reload for widget display. Y C01 started after manual T. E17 and E33 · alarms, active, pending, parked and X delta zero.
- Source checks included Standalone Strategy (26 Dec), A.3 selectors and prior Claude selection evidence, QA-0065–0071, Y audit and Issues #26 #38 #47 #48 #52–54 #71 #72 #78–84. The alternative writer and old queues remain isolated. No change to the archived content contract.

## C4-Z88 · engineering evidence

Local regression inventory 271 passing after affected reruns, including real storage fixtures with no provider transport, exact selection, visibility, stale binding, current placements and typed status. Package CRC and retirement guards checked on both variants. Chromium launcher on the authoring host lacks its binary. Use CI for browser evidence, not a simulated field result. QA-0072E remains assigned. No multi-PC, native permission or live widget conclusion follows from these tests.

### Z-88 · browser fixture review

At 1b55ae7 the synthetic dialog harness still expected only the Y gesture sequence. D25 reads saved Configuration when the always-visible fixture is rebound and after Refresh. Assert the exact read positions separately, keep the original write sequence, picker count and stale-epoch prohibition, and exercise session startup without optional Tools registration. No additional live permission or provider action is authorized. See #79 and QA-0072E E03.

At 5e81b7f the dialog regression passed. The integrated navigation fixture counted scoped evidence windows as additional save commands. Model the read response, require the bound provider, account, root and 1–32 distinct keys, and still require exactly one Current and one Chats dispatch with their respective selection stamps. See BAT-01 and #79. Field evidence awaits E01.

### Z-port · final installed API check

Inventory of both projections at 5dad7dc found four exports for an unregistered storage implementation. No distributed consumer was identified. Exclude these compatibility aliases from both artifacts, assert their absence and keep direct historical Node fixtures unchanged. See R03, LEG-01, #48 and D25. Show only section counts, state and dates in normal Configuration refresh and history messages. The audit of the release-only capability diagnostics remains separate.

<a id="qa0072e"></a>

## QA-0072E · Z-88 at 0180f34 · 30 December 2026

[Technical audit](audit-z88.md). Reconciled three anonymized files, 13 rows and 20 ordered events. G 4/5, C 5/5 P0. G-E06, C-E05 and C-E06 not tested. X_delta, check and uncommitted zero throughout. U1 zero where measured (12), B_all zero where measured (4). Original reports retained locally.

- E01–03 G-E01 failed currency before and after local Trash. Saved T, absent U and restore worked. E11–13 Claude passed. Numeric timestamps reproduce the final G state in isolated tests independently of inventory completeness. Actual G field type and transient Needs saving remain unconfirmed.
- E04–06 and E14–16 tested populated W, 52 items with one original versus a metadata-only refusal, 6/4 configuration sections with CRC and one matching Markdown each. Maintainer separately observed populated Vaults. Empty K had no catalog or settings task. Synthetic Select visible included collapsed rows. No unintended field publication reported.
- E07–10 and E17–20. First restricted automatic save on empty K in 70/2 s, unchanged repeat, alarm 1/0/1, granted access, widget toggled without reload, both stops clean. Resume 482/3435 ms. E19 still Paused at 2654 ms, one early probe can miss activation. No unattended wake inference.

## C4-AA88 · D26

A3 S1/S2/S4, L1/L2 and C2/C3, earlier QA and Z audit reviewed against the installed build. 273 Node suites passed locally with no failures or timeouts, including c4-aa and c4-aa-files. The latter uses a small DOM model. Compare actual Chromium runs on the final commit and the local evidence bundle. QA-0073 remains assigned. No field result, existing-profile upgrade or public approval inferred.

### AA-88 · installation fixture

217c2c0 passed 273 suites and the navigation job. The MV3 package probe stopped at the new collapsed-group assertion in a detached fieldset. Connect the isolated test area for native checkbox activation, remove it in finally and retain all selection assertions. The detached QA helper explicitly dispatches change. No shipped script or output behavior changed. See #78 and QA-0073 02.

<a id="qa0073"></a>

## QA-0073 · AA-88 at 7fcc5f9 · 30 December 2026

[Audit and correction of acceptance scope](audit-aa88.md). Three original reports retained locally. 9 PASS, 1 FAIL, 4 NOT TESTED, 20 events. All check, uncommitted and X_delta zero. U1 zero in 14 measurements, B_all zero in six.

- E01–03 and E11–13. Both manual downloads and reversible Trash worked. G-01 failed on Edge, ISO time=0 alone, 1000 then 1001, U 0101. Claude Chrome 1010 both times. Synthetic AA comparison reproduced 1001 at ±1 ms, not the initial 1000. Field offset unknown. No inference of content loss.
- E04–06 and E14–16. Six live groups and 843 B on G. Claude multi-group fixture and metadata-only refusal, no positive original claim. Configuration 6/4 sections, CRC, text and controls passed.
- E07–10 and E17–20. Resume 371/1254 ms, no stale Paused at 2500 ms, transitions and widget passed. Clean stops. G/C-05 and 06 unrun. No unattended wake or switch inference.

C4-AB88 uses scoped, volatile detail evidence. See D27. QA-0074 is assigned, not measured. Local and CI results are tracked in #71 and the development kit.

<a id="qa0074"></a>

## QA-0074 · AB-88 at 335131c · 31 December 2026

Three redacted files checked with the supplied validator. 5 PASS, 1 FAIL, 2 NOT TESTED, 22 events. All report zero check, X_delta, U1 and uncommitted. Validation checks structure and common identifiers. It does not establish field success.

* G-01 FAIL. E01 generation 13 → 15 overlaps the filter sweep despite stable=1. Visible 0001 versus model 1001 is inconclusive. E02 steady at 1001. E05 list-newer/long after editing. E06–07 vault-newer/seconds after save. Only time differed, detail stayed unchecked. The shipped ChatGPT panel omitted onVerify, so the tree had no action. This explains the missing control. The provider timestamp difference and whether the unchanged detail matches remain separate field questions.
* C-01 PASS. E12–18 equal timestamps gave 1010 on unchanged rows. E16 confirmed changed and retained 1001. No unchanged mismatch was exercised on Claude. Both providers restored locally and advanced generations 1 → 2 → 2 on change and repeat.
* G-06/C-06 PASS. E08–10 and E19–21 verified R → empty S including reopen → R unchanged. 52/1 inventory rows and 6/4 configuration sections, no originals downloaded. These counts cannot measure original or settings coverage. No affirmative matched proof existed to test its removal. No account change.
* G-00/C-00 PASS E11/E22, widget off, no pending subscriptions, alarms or jobs. G-05/C-05 NOT TESTED. Shutdown does not demonstrate alarm wake.

D28 C4-AC88. New panel regression fails on AB with the missing control and passes on AC source and unpacked test package. It exercises the real list render, views, tree, click and local evidence logic with simulated browser, transport and head. The earlier tree-only fixture supplied the callback directly. [QA-0075](QA-0075.md) is assigned with no field result. See #71 and kit checks for regression and build results.

<a id="qa0075"></a>

## QA-0075 · AC-88 · 200acfc · 31 December 2026

Three redacted inputs revalidated. 13 events, 3 PASS, 2 BLOCKED, no FAIL. Every event reports zero check, X_delta, U1 and uncommitted. Structure and privacy pattern checks alone cannot establish a PASS.

* Edge ChatGPT G-01 PASS E01–07. Visible enabled verification at time=0, 1001 → matched 1010 without publication. Trash 0000, restored matched 1010. Live edit E05 list-newer/long → changed 1001. E06–07 vault-newer/seconds → matched 1010, generations 1 → 2 → 2. Closes the AB missing action.
* G-05 E08–09 and Chrome Claude C-05 E11–12 BLOCKED. Both observed idle and restart without debugger, UI closed, T3 on disk, no U. Generations 2 → 3 and 1 → 2. The passive target list cannot distinguish alarms from provider-tab activity. Retain that gap separately.
* G-00 E10 and C-00 E13 PASS. No subscriptions, alarms, queued, parked or retained jobs. Widget off.
* No independent coverage matrix in these reports. [QA-0076](QA-0076.md) pending on AC. [Audit](audit-ac88.md). AD88-PREP packaged guard and historical manual migration tests passed locally. See #71 for CI disposition. No AD field run.

## AD88-M1 · 31 December 2026 · parent 8e3c2aa

#71 #72 #79. Reviewed S7 L3, D19–21, old registration and index producer, R5 discrepancy and QA-0075 limits. M1 test generated a v2 tree with the historical writer. One chat and four metadata records verified. A second synthetic Claude workspace exercised same-name files, equal-size edits, other length, local restore, Trash, missing file and index, and unindexed file. Scope violation, changed control, cancellation, lost permission and wrong root rejected. In-memory snapshots unchanged. Direct historical guards and working queue tests passed. Installed smoke uses disposable Chromium OPFS with a substituted picker. See CI and local kit for results. No live customer folder, Drive placeholder or profile upgrade evidence. QA-0076 deferred, not passed.

## AD88-M3 · D31

AD88-M3 base 6576a59. MIG-01/02/03, UI-01, ACC-01/03, BAT-03, CFG-01/02, LIB-01/02, LEG-01, JOB-01. D19–21 D26 D29 D30. Reviewed #72 #71 #53 #56 #57 #47 #79 incl comments and search migration/rebuild/v2-reader/MIG-01, history and evidence QA-0070/71/75, S7 L3, migration discussion 05 and R5 restore. No private control Vault. Keep existing writer/adapters. Verify identity, incomplete list, no startup writes, independent root, conflict, cancellation, restart and readback on synthetic roots, packages and CI. M4 for real grants/auth.

m3-rebuild.test.js passed on both synthetic scopes using the v3 backend. Interruption after receipt before acknowledgment, stale plan, repeat without reacquisition, unrelated record refusal. Simulated Claude inventory, graph, configuration and file replay passed with substituted store. Package checks with and without the module passed. See Actions for final native suite and installed Chromium OPFS/IndexedDB checks on this exact commit. Physical picker, real provider sessions, old installations and simultaneous replicas remain unqualified.

## AD88-M3R · D32

M4 ChatGPT on c12900d. After changing source the same destination passed. A physical overlap with a remembered handle is plausible but unconfirmed. The supplied destination contained eight valid first-generation records (one catalog and seven conversations), no original or configuration, no ninth payload. Repeated INCOMPLETE_GRAPH before staging. Source records, API detail and browser descriptor database were unavailable. No claim of source corruption or provider deletion. No private artifacts committed.

Reviewed S7 L3, prior R5, graph discussion 29, #72 #56 #71 #79 and D31. Tests exercise reader success with subsequent admission failure, both nesting directions, unverified identity, partial and unknown dialogue, retry and receipt recovery. Installed OPFS case uses a synthetic provider. Field qualification pending.

## AD88-M3S · D33 · 31 December 2026

#72 #56 #71. M3R field sample, source selectors S7 L3 and D31–32. 73 graphs, 11 links, 3712306 unique bytes, one catalog and one configuration. Historical positions 19 partial, two legacy-only and ten unknown. The original mixed-root rejection remains unattributed. Test remembered nested folders separately.

Two equal ChatGPT web responses contained one page of 11 messages with an earlier page indicated. A local reconstruction of that segment reproduced ten unresolved turns before the fix. M3S retained five audio references and dialogue coverage on the segment. No full live graph or original audio claim. The extension continues using its tree endpoint. Flat pages are rejected rather than joined into a fictitious tree. No private fixture included.

QA-0077 pending. Local Node suites cover synthetic voice, migration, incomplete manual JSON, controls and projection. Installed Chrome and live provider acceptance remain open.

## D34 · AD88-close / AE88-R1–R5 · 31 December 2026

[QA-0077 results](QA-0077-results.csv) and [audit](audit-ad88.md). Nine PASS reported. No unredacted input committed. See B1 C6, QA-0043, D06, D27, D33 and #77. Separate AE field evidence required.

## AE88-R1R5 · local checks · 31 December 2026

280 Node suites passed during development, including the 5000-generation inventory. Focused reruns after project naming changes covered 31 suites, plus the build label and runtime baseline. The offline UI fixture covers both providers, disjoint roots, interruption before index publication, retry, unchanged repeat, and refusal of edited Markdown and main.html.

An isolated replay of the earlier M3R copy through a simulated File System Access API produced 73 conversations, 11 original links (3712306 unique bytes), zero direct placements and one configuration. First pass wrote 161 files. Second pass skipped all 161. The offline output checker passed. No claim about the newer 74-chat copy or native browser grants. Both normal and migration-free distributions passed static verification. QA-0078 pending.

## D35 · AF88-R1 · 31 December 2026

[QA-0078](QA-0078-results.csv) and [audit](audit-ae88.md). B1 C6, D32–34, #43 #63 #72 #77. Initial generic rejection reproduced under typed archiving. Synthetic current, batch and monitor selection with both providers retained the verified graph, advanced to a newer path and skipped a repeat. Standalone mirror tests exercised setup denial, offline reconciliation, stable path, Trash, restore, edits and disable. Local M3R replay through the projection journal wrote 161 files then reused 161 (73 chats, 11 originals, 3712306 unique bytes, one configuration). No native alarm or browser grant claim. QA-0079 pending.

AF-88 supplement #77 #85. M3R replay (not the 74-chat QA-0078 archive) yielded 1 CSV, 1 MD, 2 TXT, 2 PNG, 4 WebP, 1 deliberately inert SVG.bin. Local checker verified 11 links and digest suffixes. No direct placements in this sample. Added synthetic selection, format, untracked output and filename tests. Existing connection gaps recorded in ae88-readable.md. Browser qualification remains open.

## QA-0079 · D36

[Results](QA-0079-results.csv) · [AF audit](audit-af88.md) · [QA-0080](QA-0080.md). Native 6 PASS, 4 FAIL, 4 BLOCKED, 3 NOT TESTED. Local simulations cover denied output, target mismatch, last alarm removal and local Trash badge. No native AG acceptance.

## QA-0080 · D37

[Results](QA-0080-results.csv) · [Claude events](QA-0080-events-C.csv) · [audit](audit-ag88.md) · [QA-0081](QA-0081.md). 8 PASS, 3 FAIL, 1 BLOCKED, 3 NOT TESTED. AH in-memory FSA replay of M3R, not the QA-0080 root. Interrupted after 24/73, resumed 49. Trash 73 → 72 with zero conversation payload reads, restore 72 → 73 with two reads of one conversation. Active digest map matched initial output. Native AH grant and lifecycle acceptance pending.

## QA-0081 · D38

[Results](QA-0081-results.csv) · [Status](QA-0081-status-summary.csv) · [Audit](audit-ah88.md). G/C-00 PASS, G/C-startup and G-03/04 BLOCKED, D-01 R-01 X-02 NOT TESTED. The report records 150 s of disk stability. No separate watcher traces supplied. QA-0080 Claude evidence and AH replay remain separate.

UX-0 reviewed A3 S4/S5 B1 C6 X1/X2, D35–37, QA-0079–81, Tools-UX-spec-073 and #1 #36–38 #41 #45–47 #50 #52 #71 #77 #79 #81 #83 #85. Checked packaged templates, route ownership and commands. Node PASS c4-pages, provider-navigation, ah88-lifecycle, af88-mirror, working-panel84, c3-ui-access, ui-context, ui-state, ui-worker, shared-archive-ui, vault-ui-readback, provider-current-ui. Browser scripts current-selector-layout-browser.py and rc6-navigation-browser.py blocked at Chromium launch (missing /usr/lib/chromium/chromium). No pixel, hit-test or live provider claim.

## D39 · 2027-01-01 · design review

Inputs: AH-88 package, D38 UX-0, A3 X1/X2 and session claims, QA-0081 results, user-supplied UX-1.1 HTML, 122-row comparison and subsequent maintainer decisions. [Issue and document index](../../ui-ux/registry.md). [Static audit](../../ui-ux/side-panel.md). No new provider, browser, permission, performance or release evidence. The four BLOCKED and three NOT TESTED cases from QA-0081 remain unchanged. Documentation and regression checks recorded with commit.

## D40 · 2027-01-02 · UI0-RC-01

D38/39, A3 X1/X2 and identity.session, source 38 Standalone, UX-1.3c, AH package, QA-0081. Issue searches architecture/UI/legacy incl. closed, comments on #41 #50 #52 #71 #77 #85 and historical fixes. No exhaustive external commit replay. [Inventory](../../ui-ux/ui-0/rc.md) matched 148 JS/HTML files byte for byte. check.py cross-references passed. Existing c3-manual-queue, c4-pages, ui-context, shared-archive-ui, provider-navigation Node tests passed. No live browser or Store test, no new runtime. QA-0081 BLOCKED remains unchanged.

## D41 · UI1-RCA-01 · 2 January 2027

Base 7f6ac45, D38–40, A3 identity.session X1/X2, source 38, QA-0081 and UX-1.3c. Reviewed #46 #74 #75 #82 alongside earlier #41 #50 #52 #71 #77 #85 and ownership fixes. No exhaustive replay of linked history. Changed features UI-01–04, JOB-01, ACC-01–03, MON-01–03/06, DG-01, V3-01/02. [Scope, A01–05 and remaining checks](../../ui-ux/ui-1.md).

First regression 277 passed and 6 failed. Added explicit UI1 reviewed hash layer over immutable AH-88 and root-aware fixture including negative cases. Second run 284 passed, no failures or timeouts. UI-0 structure and transition register passed. ui1.test.js exercises both providers through page-controller with simulated Chrome transport. Worker access, diagnostics and B3 separately tested. Test package 215 files and Store validation package 180. Offline Qt WebEngine DOM check reached nine sections RU/Claude at nominal 320 px and rendered 8 saved, 1 skipped, 2 remaining. Minimal platform lacked normal font rendering, so visual acceptance remains open. No installed Chrome session, real folder or provider exercise. Prior BLOCKED cases unchanged.
