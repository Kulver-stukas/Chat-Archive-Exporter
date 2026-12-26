# A.2 · Diagnostic experiments and testing recommendation

[Trace](README.md) · 26 December 2026 · .88 / 79b98a6 · Node 24.24.0

**Recommendation for review.** Use one reversible experiment per disputed dependency. Run it on an isolated copy whenever static evidence already identifies a meaningful uncertainty. Schedule a browser build only when the missing observation depends on Chrome, native storage, an actual provider or a browser lifecycle event. No field kit or release is warranted for the two experiments below.

## 1 · Disable one call to the typed folder holder (#81)

[Probe](holder-probe.cjs) · [observations](holder-results.json) · [all 250 suites compared](fault-comparison.csv)

In a temporary copy, replace only the call to ChatArchiveVaultContext.working in the typed probe in lib/background-services.js:41 with a thrown diagnostic error. Do not disable the whole offscreen document or modify the reference hashes. Use the .88 background84 fixture, actual VaultContext and actual offscreen message handler with simulated transport and directories. Observe enabled state, alarm, worker access, holder result and successful retain messages. Run baseline, fault and restored control for both providers.

| Variant | Existing targeted suites | Worker / enabled / alarm | Holder / retained | Successful retain replies per provider |
|---|---:|---|---|---:|
| Baseline | 8/8 | granted / yes / armed | granted / true | 5 |
| Injected failure | 8/8 | granted / yes / armed | error / false | 0 |
| Restored | 8/8 | granted / yes / armed | granted / true | 5 |

The five replies count calls during this fixture, not five folders or writes. Both providers gave the same result. The new observation discriminated the fault while those eight existing suites stayed green. A separate full native run on the same one-line fault produced **245 passes, 5 failures, 0 timeouts**. All five failed at the same reviewed-file digest guard in tests/runtime-release-baseline.js:28. They establish source drift. They do not diagnose holder behavior. Other checks in those suites may not have run. The untouched reference passed 250/250. The full run was not repeated on restoration. The probe reran the eight targeted suites and the integration observation.

To repeat the targeted control, run `node docs/development/cae-transition/a2/holder-probe.cjs` from this checkout. For the full contrast use a disposable checkout of 79b98a6, run `python3 tools/run_regression.py`, substitute the exact single statement specified by the probe and repeat with a separate output directory. Never rebaseline to suppress a diagnostic failure.

**Limit.** This does not simulate Chrome permission expiry, real worker termination, actual provider calls or a successful autonomous disk write. It cannot identify the cause of QA-0057B. It establishes a missing cross-component assertion for .88. Carry it into the integrated test. Use native evidence for grant lifetime.

## 2 · Remove an apparently unused popup script (#48)

[Probe](popup-probe.py) · [observations](popup-results.json)

The declared popup loads panel.js and the provider shell. Neither popup.html nor the manifest binds popup.js. The current packagers include root JavaScript files. A temporary removal, followed by restoration, produced these results.

| Variant | Targeted tests | Extension and Store ZIP validation | Missing from release workflow required list |
|---|---:|---|---|
| Baseline | 5/5 | pass | none |
| Without popup.js | 5/5 | pass | popup.js |
| Restored | 5/5 | pass | none |

The only lost entry in each archive was popup.js. All other entry bytes matched. Restoration reproduced the original entry maps. The explicit required list in .github/workflows/publish-release.yml:88 would fail its membership check. The probe evaluated that list locally. No GitHub release, hosted workflow, browser launch or publication was performed.

Run `python3 docs/development/cae-transition/a2/popup-probe.py` from this checkout. Do not remove the file based on this result. In A.4 review release consumers and frozen runtime checks. Couple any approved removal to package verification and a real popup smoke test on the next appropriate build.

## Decision rule for field work

- First identify the precise caller, expected observable difference, nearby function that must stay healthy and restoration control. If the answer is already in static dependencies or historical QA, skip the live assignment.
- Use a temporary copy and an explicit failure or counted stub. Do not fake success. Test a single variable. Check activation, result, side effects and recovery independently. Compare unchanged behavior with a positive control.
- Use an unpacked test build when simulated state cannot resolve a consequential question. Examples include native grant loss after idle, tab reinjection, user gestures and provider-specific content delivery. Use disposable profiles, roots and synthetic chats. Do not instrument the worker with a keepalive that changes the condition being measured.
- For #81, first verify that the control captures an eligible change while all CAE pages are closed. If the control fails, do not spend a second run on the fault build. If it succeeds, compare an isolated variant with the same provider state and grant type, then restore. Verify disk contents before reopening CAE. Exercise ordinary ZIP as the offscreen shared-dependency control.
- Reuse the smallest relevant suites and reserve full CI for a new baseline, a disputed cross-cutting change or a proposed merge. Escalate to a human only for an unresolved observable. Passing tests after a deletion never suffice when the path was not exercised.
