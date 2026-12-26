# A.3 · Decision rule for A.4 and B

Source: 26 December design consultation, final question on production relevance and the four possible outcomes. Apply the question to a behavior at a specific call site. A module may contain several answers. This is an audit method. A.4 still owns the final list.

| Question | Treatment | Required evidence before removal |
|---|---|---|
| Does the final product need this behavior, including a safety guarantee or deferred Readable operation? | Preserve its observable result. Extract the existing boundary in B. In C substitute CSD/v3 where required. | Ordinary caller, eligibility, provider split, structured outcome, negative test and readback where applicable. |
| Is the remaining code for diagnostics? | Isolate privileged inspection, fixture injection and tracing. Keep ordinary user-facing recovery and status available. | Report redaction, disabled-mode and scope checks. Verify no dependency on a developer flag for normal recovery. |
| Is it a temporary stub, duplicate entry or experimental shortcut? | List the specific entry for retirement. Trace callers and consumers only as far as needed to identify what breaks. | Verify usage, registration, packaging, tests and the surviving ordinary caller. No replacement implementation for a redundant shell. |
| Is it obsolete production code? | Mark the concrete legacy dependency RETIRE IN C. Keep the route usable until replacement. | Identify what breaks **and** transfer any required invariant and test. Check startup, alarms, imports, package contents and zero v2 writes. |

Unknown purpose stays unresolved. Lack of a test or a failed observation alone cannot authorize deletion. Record operation ID, symbol, caller, owner, class, dependency, invariant, old and replacement tests, decision and blocking condition. Use [A.2 operation IDs](../a2/operation-paths.csv) and [working registrations](../a2/working-routes.csv).

## Application to the 33 working registrations

This grouping covers action names once. It classifies the registration separately from its destination. No inference of 33 duplicate buttons or 33 removable implementations is valid.

| Existing actions | What breaks if removed now | Review treatment |
|---|---|---|
| initialize, open, reconnect, forget | Root registration, verification, explicit recovery or removal of a shortcut | Replace duplicate entry surfaces only after ACC-01–03 preserve user gesture, paused state, real root and accepted jobs. Forgetting a shortcut cannot redirect work. |
| save, selected, inspect, uploads, versions, append, batchStatus | Full path, selection, attachment placement, late version, evidence or interruption status | Keep services and partial outcomes. Retire duplicate UI after CUR-04, BAT-03, LIB-03 and V3-01/02 give equivalent ordinary calls. Use P4. |
| monitorStart, monitorPause, monitorStatus | Only separate tracked v3 path and its observation | Preserve activation, pin and queue. Retire shortcut after MON-01–06 and #81, with discovery verified separately. |
| liveConfig, configHistory | Direct capture and saved history | Preserve provider path through CFG-02. Section count cannot justify dropping other sources. Use P2. |
| changeOutput, readable, collection, collectionConfig | Projection, opt-in configuration and destination isolation | Retain RD-01 cases and service. Resume projection work after C. Isolate developer-only render controls. |
| saveConfiguration, previewRebuild, rebuild, policyExport, policyCompare, resetPass, defer, reconcile, preserve | Indexed import and optional legacy recovery tools | Separate indexed_v2 dependency from liveConfig. Review dispositions under LEG-01 and #72. Preserve read-only source, scope and non-overwrite invariants. No mandatory migration. |
| replicaReview, inventory, review, restore | Cold inventory, conflict checks, retention diagnostics and exact-version recovery | Isolate diagnostics. Preserve MT-03 checks, explicit confirmation and generation identity. A review grants no permission to delete. |

Additional mixed cases include Support Report versus privileged traces (DG-01), UI binding versus lock ownership and interrupted publication (MT-01/02), and unused popup.js versus the release check (#48). Retiring a v2 lock layout does not remove the need for mutual exclusion. Keep controls on the JS boundary during B. Compare unique behavior of each HTML shell before consolidation.

## Planning advice retained for review

The consultation followed A.1. A.2 already mapped repeated selectors and shared calls. Keep those results and group future work by operation. Within C, the proposed order is Current/Chats and independent ZIP, then policy/background and recovery, then Library/Configuration and final v2 removal. Cross-cutting access, originals, projects, Trash and integrity remain prerequisites wherever consumed. This order is a planning aid, without independent releases. Keep D07 at every step. #81 needs early evidence before choosing a write strategy. An inconclusive run does not block unrelated extraction or select a new transport.
