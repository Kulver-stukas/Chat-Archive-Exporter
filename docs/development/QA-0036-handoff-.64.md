# QA-0036 .64 — field handoff and developer review (2026-12-16)

**Outcome: PARTIAL / MIXED; not a passing release gate.** Field evidence: two selected QA conversation CSD exports, maintainer screenshots and direct manual observations, two delivered ZIPs. User reconfirmed Change, Disconnect and other Vault menu operations work for both providers when operated directly; this does not qualify all cross-root invariants.

| Case | Evidence / disposition |
|---|---|
| C01 | PASS for exercised Claude pointer/keyboard, masks and excluded duplicate-name file. ChatGPT complete coverage not established. |
| C02 | PARTIAL: Claude close/reopen persistence and context separation; append/edit/branch exhaustive retest open. |
| C03 | PARTIAL: ChatGPT popup staged settings before Apply, Chat off + Library on persisted in reopened surfaces; reversed Library only. Actual new inventory job and independent enable not qualified. Existing Common Trash/navigation browser CI failed on .64. |
| C04 | PARTIAL: Claude metadata-only duplicate names, partial catalog; do not infer original bytes. |
| C05 | PARTIAL: Change confirmation cancel, picker cancellation, Disconnect cancel/confirm, reconnect and Change A→B observed; no full hashes or prepared receipt. |
| C06 | PARTIAL: manual ZIP delivery and CRC confirmed for both, ChatGPT disconnected; Claude had A bound and explicitly chose Download ZIP (not a no-Vault proof). Active-writer block not qualified. |
| C07 | NOT RUN. |
| C08/C09 | PARTIAL / FAIL: ChatGPT empty/disconnected scope lacks comparable live Files/Configuration; transient surface context mismatch also observed. |
| C10 | FAIL: historical A queue/conflicts/current-index evidence remains visible as current status on B or disconnected state; Settings and side-panel candidate attribution sometimes diverge. |
| C11a | NOT RUN: independent clean scope/first activation. |
| C11b/C12 | PARTIAL: B empty, no observed replay/copy; 15 queued + 2 buffer conflicts on ChatGPT A preserved. Full physical-root hash, active job/recovery and same-name-root tests remain open. |

## Browser confirmation diagnosis

The tester/operator split exposed `Must be handling a user gesture to show a file picker` after the browser JS confirmation. Another attempt opened the OS picker successfully; Cancel returned `AbortError` / `The user aborted a request` (expected cancellation, not picker failure). Operator retried direct Change → OK → Choose folder. Both controllers use `window.confirm()` followed by a directory picker. Replace the two Vault confirmations with a common extension-owned HTML dialog patterned on Trash. The confirmation button must invoke the picker synchronously in its user event, with no await, close-event callback or remote round trip before invoking it. Revalidate the frozen context/root and job guards; native OS folder/permission prompts are not replaceable and retain the human handoff. Cancel and Escape must not mutate any binding; AbortError is neutral cancellation, but permission/activation/errors other than AbortError still surface.

## Offline ZIP verification

Both supplied ZIPs are readable and every member passes CRC. Neither has attachment bytes. Each contains exactly one CSD under the expected conversation ID, plus the operation report. ChatGPT aggregate report: partial=false, prepared=1, failed=0, capture completeness unknown=1 (not proof of current capture). Claude aggregate report: partial=true, prepared=1, failed=0, incomplete=1, unavailable=1; per-chat report gives `CATALOG_ONLY_UNVERIFIED` for `duplicate.csv` (13 expected bytes, no messageId, fileId or localPath; received/stored=0). This is honest incompleteness, not evidence of corrupt ZIP or a verified transferable route. Inspect source identity separately; never select a same-name catalog entry as proof.

- ChatGPT ZIP SHA-256: `c70ead991ad0c824cb8ab833b64cb385febd7f14091387e298514d4dff2430a8`.
- Claude ZIP SHA-256: `7ab2718ce9e899e522222c3c9b302a992b67476e187b44d676069ce03e64c602`.

## Follow-up before acceptance

- Repair dialog/handoff path; retest confirmation Cancel, Escape, operator delay, picker cancellation, denial, success and stale workspace on both controllers and supported surfaces (popup Change continues in the persistent side panel/Settings). Test actual pick and permission on Windows QA; do not replace the OS dialog with a mock in field QA.
- Resolve live read parity and distinguish saved root data from provider inventory (no disk writes for inspection).
- Resolve bound/candidate/parked-root attribution and synchronize Settings/Panel; retain exact backend writer/pin/receipt checks.
- Qualify clean first activation independent of historical root; preserve old work and never replay it in another root.
- Resolve C03 navigation CI Apply failure; finish remaining C01–C12 independently. Maintain existing scope and no Memory capture.
