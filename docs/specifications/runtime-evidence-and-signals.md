# Common runtime evidence and signals — contract supplement

Status: design requirements after QA-0006, 2026-12-08. Extends the existing [Provider Capability Contract v1](provider-capability-contract-v1.md), [Common Activity checkpoint](../development/0.2.3-rev9.2-common-activity.md) and #10/#7. It is not a second production status API or an implemented schema. Extend the current contracts compatibly, or explicitly version incompatible changes at implementation; review enum/field names and schema together. Keep existing runtime and wire readers until preservation gates pass.

## 1. Distinguish observations, decisions, current state and presentation

| Layer | Responsibility | Must not infer |
| --- | --- | --- |
| Adapter | Return permitted, verified scope, typed remote observation, category/representation coverage, stable identities or unresolved evidence, transport result | Local file saved, writer ownership, local deletion, badge, retries or user intervention |
| Semantic Core / catalog | Address resources, objects, revisions, placements and relationships; validate and merge only supported identity evidence | Same object solely from display name/size, successful original transfer from metadata, full coverage from a successful request |
| Storage Port / Writer | Validate final write set; return scoped committed/verified/conflict/pending evidence, writer admission, owner and recovery decision | Remote deletion from absence, provider permissions from file access, global block from unrelated workspace |
| Common controllers | Apply policy to validated observations, decide retry/hold/commit/recovery/lifecycle and publish current action requirements | Successful job from partial output, failed data from unknown capability, another provider's state as local |
| Common Activity | Preserve bounded, typed, redacted historical events and evidence correlations | Authorization, retry or badge from historic event alone |
| Common Status / UI | Pure projection of current controller state and effective capability onto badges, Monitor, popup/panel/widget and diagnostics | Reconstruct policy from human text, provider name, aggregate historical conflicts, or the most recent log line |

No new global event bus or telemetry required. A controller remains owner of its durable job state. Events are observations of transitions, not commands or a second checkpoint store. Current state is read/derived from authoritative scoped controller state and can be reconstructed after restart without replaying the truncated Activity journal. Use the existing common status/activity modules and explicit producer/consumer contracts.

## 2. Required data distinctions

These are logical fields/semantics, not an approved exact JSON layout.

- Scope: verified provider-qualified workspace, bound root identity when storage is involved, observation time, context epoch/generation for live views; reject stale view publication or mismatched workspace. Do not persist UI epoch as document identity.
- Correlation: job/operation ID, lane/subsystem, scan/observation ID and relevant committed snapshot/index/transaction revision. Include a stable redacted resource/placement alias in diagnostic detail where necessary. Compare counts from the same scope, generation, category and observation; distinguish observed, retained, eligible, archived, unavailable, pending, and completed transfers. Unknown count is not zero. A complete job is not a complete provider inventory.
- Coverage: exact category/collection, query/representation, requested policy and known limits, pagination termination and reasons (partial, unknown, unsupported, not requested, restricted, failed, complete within stated scope). Complete Library does not imply complete inline image, all generated files or all provider resources. Successful zero-row observation does not alone establish verified absence.
- Resource evidence: logical source identity and namespace, object/revision/representation identity, placement relations, observed metadata, alias evidence and resolution confidence. A metadata-only component, extracted text, preview and verified original are distinct. Preserve unresolved relations and competing observations; do not promote a representation to original on MIME or filename alone. An unavailable original is not a storage failure.
- Transfer/commit outcome: requested versus obtained representation, validated bytes/size/hash, committed record/transaction and local verification level. Conversation saved/up-to-date, resource discovered, resource requested and resource archived are independent. A 0/0 progress count is not proof of full resource coverage. Do not permit deletion of a QA fixture to establish normal lifecycle before exact original archive evidence is positive.
- Absence evidence: fresh complete eligible collection(s), exact identity, other current placements, independent qualifying scan IDs, absence count, protections and decision reason. Historical gallery association without current file identity may justify a hold, not positive presence, restore or deletion. Distinguish missing placement from missing object. No lifecycle advancement on unverified, cancelled, limited or incomplete scans. Keep historical references separately from currently verified placements. Respect existing protected restore, shared reference, move budget, scoped writer and journal checks.
- Transport: typed cancellation, timeout, transient failure, cooldown, authorization/scope error, malformed/limited result. Preserve caller cancellation and bounded request deadline across bridge, retry waits, body/stream and controllers. Cancelled or limited operations must not manufacture complete scan, successful commit or absence evidence. Existing supported browser range remains.
- Writer: own scope, phase, pending write, admission outcome, contention vs permission vs unresolved review, recoverability, automatic retry deadline when known, reason and transaction outcome. Historical fingerprint participation alone is not contention. A grant does not prove writer readiness. Use #7 owner/session/operation and verified recovery evidence. Do not expose a foreign workspace claim as a blocking signal for an independent write.

At each boundary use a finite allowlisted result/reason vocabulary, with explicit unknown/default fail-closed behavior where admission requires positive evidence. Generic consumers must not parse display strings, identify a provider by error text, or rely on a raw provider payload. Redact diagnostics: no tokens, personal account IDs in public reports, raw paths, conversation payloads, signed URLs, Memory, private tool traffic. Local correlation may use scoped IDs internally. Bounded event payloads; no unbounded logs or repetitive heartbeat events in Activity.

## 3. Current signaling and recovery

Build on `contracts/status.js` and `lib/common-activity.js`; existing v1 projections are transitional. In the reviewed status contract, the indicator table defines STOP, while the aggregation routine currently selects ATT/WAIT/REC/IDLE/?/MAN, not STOP. This is a common mapping issue, not a Claude adapter defect. Preserve accepted behavior until #10 transitions are deliberately implemented/tested.

| Current condition | Required projection / authority |
| --- | --- |
| Monitoring disabled by user | MAN (or explicit paused/off); never imply monitoring enabled |
| Enabled, no ready or pending work | IDLE |
| Active operation progressing | REC where recording is applicable; explicit lane/progress |
| Automatic wait/retry/settling/cooldown | WAIT and reason/deadline if known; no user intervention claim |
| Pending unsaved write blocked by verified competing writer in the exact workspace | STOP per #10, automatic retry, monitoring stays enabled; distinguish local queue/ordinary busy and foreign scope |
| Actual unresolved action needed (permission, verified scope reconnect, uncertain claim, unresolved integrity conflict requiring choice) | ATT with actionable reason; precedence over normal progress |
| Unknown/unavailable observation or capability; ordinary metadata-only limitation | Explicit unknown/unsupported/partial indication at feature/operation level, not automatically ATT or STOP |
| Verified own orphan automatically reconciled / expired temporary condition cleared | Current state recalculated from remaining conditions; history preserved; no sticky ATT |
| Historical failed/conflict/partial capture but no current action needed | History/warning only; no current ATT |

Finalize priority for simultaneous lanes with #10, including ATT above STOP and STOP above ordinary WAIT for an affected pending write; do not hide active job details or conflate monitoring policy with writer state. User-requested pause/cancel and transient automatic recovery are separate. Scope badge aggregation to verified context; unrelated workspace states may appear only in explicitly labelled overview. Unknown must not be converted to false readiness. Do not set action-required solely from a nonzero conflict count or a terminal historical event.

## 4. Diagnostics and verification

Extend the existing common Activity/status/Tools model, not a Claude-only troubleshooting interface. A summary may say "incremental complete"; read-only diagnostic detail must preserve coverage, reason, scan ID, before/after committed revision, relevant counts, lifecycle/hold outcome, writer recovery and action-required source. Keep data bounded and separately report omitted/unavailable detail. UI and exported report must share definitions. If two totals cannot be matched to the same snapshot, do not assert mismatch or missing data. QA needs a reproducible candidate provenance record: manifest version plus CI artifact source commit and package checksum/build ID, verifiable without relying solely on version or altering the manifest with a circular hash. Operator confirmation of a disposable profile is distinct from independent attestation.

Acceptance fixtures, independent of a particular live provider:
1. Same display name and size, distinct IDs; same source with separately observed representation; multi-component native object with same logical ID and distinct revision evidence. Preserve ambiguity and original requestability.
2. Complete Library but unobserved conversation-generated images; metadata-only resource; saved conversation with unarchived original; zero requested transfers with unknown discovery coverage. No false complete, false saved or false deletion signal.
3. Same scan/revision and different count categories, versus stale cross-revision responses; bounded diagnostics correlate exact decisions, not raw text.
4. Partial/cancelled/oversized scan preserves previous valid snapshot and absence history; multiple independent complete absences and remaining placements; verified archive and restore prerequisite.
5. Same-workspace competing writer with pending write vs unrelated workspace claim; permission revoked, stale local claim recovered, foreign uncertain claim, user pause, retry, multiple lanes, restart and context switch. Correct ATT/STOP/WAIT/REC/IDLE, no leakage or sticky historical state.
6. New synthetic provider and independent Storage Port supply the same typed facts; common controllers and UI require no provider-ID branch or physical-path knowledge. Real provider fixtures supplement but do not replace these contract tests.

## 5. Implementation sequence

rev.10.1: inventory current producers/consumers and writer result/guard scopes, specify typed writer/storage outcomes and status projection invariants, include #33 read/write validation preflight; preserve current runtime paths until migration tests pass. rev.10 subsequent slices: common writer/coordinator, scoped contention and recovery, common diagnostic evidence, scoped lock/ATT/STOP tests (#7/#10). rev.11: CSD object/revision/representation/placement relations (#31/#32), unresolved evidence. rev.12: common inventory/transfer/job outcome and cancellation contracts (#34), safe resource reconciliation (#29). rev.13: common category-scoped lifecycle/monitor decisions (#28), reliable correlated Activity. rev.14: finish one UI and all surfaces consuming shared state. rev.15: substitutions, fault injection, actual UAT and release gates. Provider-specific investigations are backlog items, not blockers to contract implementation; demonstrated safety/integrity violations still gate affected paths.
