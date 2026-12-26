# #81 · Focused native check, not yet executed

A.3 protocol · 26 December 2026 · QA-0052/53 P08, QA-0053A H2, QA-0055 R1–R5, QA-0057A/B, RES-0033A, HUM-0012/0015A and the S1–S6 design consultation

**Decision needed.** Can a verified eligible change reach the intended native directory with no visible CAE page and after actual worker idle? Separate access retention from scheduling, provider freshness and publication. The question remains open for .88 under these conditions and for the integrated path. No bulk rev.2 run.

## Control first

1. Use an unmodified .88 test copy, disposable Windows profile and local physical folder per provider. Record installed build, browser version, platform, initial grant type as observed or unknown, scope alias, original root alias, policy and alarm interval. Keep provider tabs available. No OPFS, synced folder or real archive. Verify an ordinary remote ZIP, an initial saved revision of A and B and a known successful write with UI open. Exclude B, enable tracked explicitly. Keep this activation distinct from manual save.
2. Close panel, options, popup, access tabs and visible extension pages. Detach worker DevTools and any port, debugger or periodic observer that prolongs the worker. Change A and B with different completed test replies. Create C outside the tracked set. Wait for the real scheduled interval plus observed cooldown and retry deadlines. One minute is not a universal interval. Distinguish no wake, pending freshness, failed permission, writer error and verified capture.
3. Before reopening CAE, independently inspect a stable copy of the target. Verify the new content of A, predecessor, unchanged B and absent C. Check there is no stale pending operation and compare a second unchanged scan. Record only anonymized outcomes. If a snapshot raced a commit, repeat after stability. Missing evidence of idle or alarm gives INCONCLUSIVE for S2 even if A changed. A failed control ends comparison with a fault variant. Diagnose that control first.
4. Where existing observability is insufficient, use a separately identified diagnostic copy with the same grant and policy. Log bounded event transitions without polling or a keepalive. Distinguish an observation that creates a context from a passive check. No second provider, switch of grant type or test marker in the same intervention. Repeat the control after restoration. Recheck ZIP as it shares offscreen infrastructure. A separate disposable marker with byte readback can isolate folder access only. It cannot replace proof of a committed chat.

## Observables

For each event record relative time and anonymous run, worker and holder epochs. Capture five independent observations when available. Use unknown for unobserved, absent only for confirmed absence.

- Context existence before creation or retry. A context snapshot alone says nothing about lifetime.
- Holder lifecycle including request, creation or reuse, acknowledgement, retain result, release, observed disappearance and sanitized failure stage.
- Document readwrite result from the actual holder. A diagnostic query must not recreate a lost document.
- Worker readwrite result on the same binding, independent of active/paused, queue and root verification.
- Disk outcome from independent readback, including changed revision, validated bytes or typed refusal and unchanged prior archive.

Use the [empty record sheet](access-template.csv) once per run, duplicating lines for events. No raw identifiers, chat text, paths, tokens or unfiltered logs. The .88 path is lib/background-services.js:38–45 → lib/vault-context.js → offscreen.js:74–85. The experimental access.mjs observation belongs to rev.2 only.

| Scenario | Controlled difference | Evidence needed |
|---|---|---|
| S1 | Visible pages closed, worker still active if naturally observed | Document and worker access plus verified eligible write. Mark worker lifetime unknown if not observed. |
| S2 | Natural idle followed by alarm wake | Distinct worker instance and alarm evidence, holder continuity or loss and actual A/B/C readback. Forced termination is a separate recovery case. |
| S3 | Loss of holder and later recreation on a diagnostic copy | Verify loss before recreation, grant in new holder and worker, no hidden prompt, correct refusal or verified recovery. Preserve the queue and original root. |
| S4 | Paused, permission lost, then explicit Reconnect | Same binding and exclusions. No activation or background writes during pause. Resume separately and verify one eligible update. A retained grant cannot qualify the lost-grant case. |
| S5 | Full browser restart | Record observed grant, activation and wake before reopening CAE. Check safe attention state if needed, explicit recovery and no silent retargeting. Repeat paused separately. |
| S6 | Edge on Windows | Repeat S1, S2 and S5 with equivalent provider fixtures and observed grant type. Report differences separately. |

Run S1/S2 first for the missing native condition. Escalate only the branch that changes a pending decision. For C require both providers and browsers, independent scopes, denial, unchanged scan and recovery. Use a fresh explicitly full policy separately to require discovery of C. A missed alarm, failed detail confirmation or lost binding has a different owner from holder failure. Neither a single success nor a single failure closes #81, diagnoses rev.2 or selects a different write transport.
