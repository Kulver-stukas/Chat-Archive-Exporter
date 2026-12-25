# Standalone preparation · #71

## 1.2.2.84 Current · test distribution

Only the inner CAE-1.2.2.84-Standalone.zip from the Standalone contracts workflow is installable for this test. Extract it into a dedicated folder. The source manifest continues to serve the frozen integration baseline. Use a separate test profile with fresh local folders. No Store submission or upgrade.

Run python tools/package_standalone.py dist/CAE-1.2.2.84-Standalone.zip to reproduce. The workflow verifies the actual worker and isolated provider bridges with synthetic responses and OPFS in Chromium. It checks the download handoff. Verify actual downloaded files, native folder permissions and persistent disk data independently.

[QA-0056](QA-0056-Current.md) · [RES-0032](../research/RES-0032-Isolation.md) · [HUM-0014](HUM-0014-Current.md)

## Historical Phase 1 · #71 #79

The typed writer now obtains browser root identity and locking directly from the shared coordinator. The standalone writer test imports no legacy Vault. The earlier fixture remains for comparison. Standalone UI and policy modules are isolated from installation and tested with injected ports. Browser composition, production adapters and ZIP removal remain open. See [the active roadmap](0.2.2-architecture-completion-roadmap.md).

### Initial preparation record at bf06351

This branch is internal. Keep the .88 test build and QA-0055 on the integration branch. Do not install this checkout over .88 or submit it to the Store. The numeric version stays at the base until the package qualifies for a distinct test build.

The typed registry exposes only vault-v3-fsa. Explicit requests for the old backend fail. The shared coordinator owns withArtifactGuard. The old writer delegates to it while the legacy composition still exists. The two-provider test supplies a restricted writer interface with only storage, physicalRootIdentity, acquireLock and withArtifactGuard. It still uses a fixture based on the old writer.

Run node tests/standalone-registry.test.js and node tests/monitor-revision88.test.js. Build an internal runtime archive with python tools/package_store.py dist/internal.zip then run python tools/check_standalone.py dist/internal.zip. Expect rejection at this stage. The first inventory has nine excluded files and 22 direct references across worker, popup, options, panel and offscreen. This check covers known paths, manifest entry points, script tags and literal importScripts dependencies. It cannot certify dynamic execution or detect copied legacy implementations.

Remaining work before 1.2.2.84

1. Supply physical root identity, access and the common coordinator directly without constructing the old writer. Keep the existing browser handle store and locking protocol. Test two provider scopes, same-named roots, denied access, interruption and replay.
2. Remove compatibility factories and legacy subscriptions from the active composition. Isolate saved legacy jobs on upgrade. Never redirect a pending operation. Separate the v3 monitor from legacy alarms and deletion observers.
3. Replace remaining manual, library, trash, recovery and configuration dependencies in all five entry points. Remove redundant Tools controls. Remove obsolete files from both install archives. Enforce the package check in CI before upload and extend it for dynamic registration.
4. Require a fresh-root test, zero writes to v2, reconstruction after removal of derived indexes, a browser restart, and QA-0055 evidence before promotion. Retain the original branch. No migration in this step.
