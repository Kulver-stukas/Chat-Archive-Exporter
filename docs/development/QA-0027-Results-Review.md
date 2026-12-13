# QA-0027 — field evidence review · 2026-12-13

Target: CAE 0.2.2.54 / rev.12.12.2 Storage Command Convergence. Reviewed the supplied QA conversation export, two successive report attachments (including the final supplement), selected-export report and six fixture downloads. Record only sanitized evidence. No account or conversation identifiers, physical paths or raw chat contents are copied into this repository.

**Disposition:** scoped functional acceptance of .54 as the development baseline for rev.12.12.3. Overall QA-0027 is MIXED; the milestone and release gates remain open. Runtime version was observed by the tester; installed package provenance is not independently established.

## Field cases

| Case | ChatGPT | Claude | Evidence and limits |
| --- | --- | --- | --- |
| S01a | PASS | PASS | Enabled .54 MV3, verified runtime label. |
| S01b | NOT TESTED | NOT TESTED | Operator updated before test; no before-state of settings, binding, accepted jobs. |
| S02 | PASS | PASS | Tester read both X pairs, index entry, completion and up-to-date list state after closing/reopening panel. |
| S03 | PASS | PASS, scoped | ChatGPT: first 1 saved + 1 skipped, repeat 2 skipped. Claude: 2 skipped on both attempts because background capture had already saved Y; live first publication via selected route remains untested. |
| S04 | PASS, scoped | PASS, scoped | Tester confirms Y contains previous pairs plus third pair, X unchanged. Separate incomplete/weaker capture, graph/resource evidence and replacement scenarios not qualified. |
| S05a | PASS | PASS | Accepted operations completed after closing panel. |
| S05b | NOT TESTED | NOT TESTED | Reload between operations changed worker and required ordinary Vault reconnect. There was no pending accepted job at reload. Not a durable recovery pass. |
| S06 | PASS | PASS, scoped | ChatGPT full 0/4 → 3/4 → 2/4 sequence plus HTML/CSD. Claude initially could not find individual selectors; after switching active chat, four rows appeared and Q2/A2 CSD downloaded (2/4). The full toggle/refresh sequence and Claude HTML are not demonstrated by the supplied supplement. |
| S07a / A03 | PASS, current B only | N/A | Tester navigated provider history and returned to B. Both the two-message and four-message Format fixture CSD exports contain the current first answer. No evidence of an export bound to historical A while A was displayed. |
| S07b | NOT TESTED | N/A | Historical/stale selection not established; no replacement in Vault authorized. Do not require a new CAE branch chooser: use actual provider branch evidence where exposed; otherwise mark unsupported/unverified. |
| S08 / A06 | PASS, scoped | PASS, scoped | Operator forced reload without reconnecting Vault. Provider sessions stayed connected. ChatGPT selected All (4/4), Save to Vault disabled; Claude selected Q2/A2 (2/4). Both local CSD files verified. This proves local download with an existing binding awaiting access, not a clean profile with no prior binding/storage profile. ChatGPT exact selected-pair no-Vault variant not shown. |

The report describes positive X/Y file and index evidence (including matching byte lengths), not an independently recomputed physical SHA-256 audit. The supplied ZIPs do not contain those Vault files or writer journals. No live data-loss, duplicate file or wrong-chat write is reported in these bounded cases. Do not infer global absence of such faults, or proof of full dialogue-tree capture.

## Independent artifact review

- Six Downloads artifacts: ChatGPT X HTML (one turn, two blocks Q2/A2) and corresponding selected CSD (two messages, same recorded semantic SHA-256); ChatGPT Format fixture CSD (2) (Q1/A1), Claude X CSD (Q2/A2), ChatGPT Format fixture CSD (3) (both current pairs), and ChatGPT X CSD (1) (both pairs).
- Selected CSD documents retain completeConversation=false and unknown conversation coverage. Selected IDs and message contents were inspected; no missing selected pair or mixed alternative response was found. Recorded semantic digest equality is not an independent recomputation of the CSD semantic hash.
- Both report attachments independently match their recorded byte lengths and SHA-256 in the enclosing selected-export report. This verifies the two exported attachments, not the hashes of the archived chats in Vault.

## CI and package evidence

Runtime commit `7cc8acb227f83c7cf26b7088ae06822f2a136aa6`. GitHub regression run 49145080762 and Common Trash browser run 49145080728 completed successfully. Native suite step, syntax/package validation, packaged MV3 startup and artifact upload succeeded. Developer implementation record reports 197/197 suites and eight synthetic storage/replay combinations. Test artifact 16689038610 is available in the successful run. No assertion that the operator's installed package matches this artifact byte for byte.

## Carried work (no repeat of accepted routine cases)

- 12.12.3: finish backend isolation, compare revisions using typed evidence; matching rendered Markdown is not evidence of graph equivalence. No common-module YAML or physical layout dependencies. Keep v2's graph coverage unknown.
- 12.12.4: qualify fresh Claude Selected write (X already archived, Y not yet archived, if this can be arranged safely without modifying background policy or deleting files); distinguish manual from background attribution. Verify predecessor retention, weaker captures, competing writer admission and non-prefix/branch changes.
- 12.12.5: independently qualify current-dialogue status, physical integrity and all coverage dimensions; preserve unknown rather than manufacture proof.
- 12.12.6: targeted live pending-job recovery at a verified safe waiting boundary, using an operator-assisted normal reload if necessary; no forced process termination or interruption of physical writes. Confirm accepted job identity, cursor, predecessor, payload/index/receipt and exact once-only effect. Test a subsequent same-profile upgrade with actual before/after evidence instead of reconstructing .53 → .54 retroactively. Retain synthetic write-boundary fault tests. Carry actual A-branch/stale-selection export (if provider exposes it), missing Claude S06 details, and no-prior-Vault download as distinct checks. A temporary missing permission does not establish writer-independent provider admission.
- 12.13: the successful downloads without active Vault access are useful evidence but do not prove the minimal adapter can operate without a storage profile or writer. Preserve the Provider Contract / Registry invariant.
- 14: the missing Claude message selector until a chat switch and transient bridge/label observations remain lifecycle/UX evidence. Do not add another provider-specific legacy UI path to compensate.
- Existing background conflicts and unrelated local file divergence remain untouched. Do not close existing Issues solely on this report.

No runtime change, no version bump, no Store promotion. Continue rev.12.12.3 from the integrated line; update future test instructions at the appropriate build boundary.
