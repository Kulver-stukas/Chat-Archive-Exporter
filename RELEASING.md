# Release procedure

## Branches

- `v0.1`: maintenance baseline for the completed 0.1 feature line, including future necessary bug/security fixes.
- `main`: current public source until a successor is explicitly promoted.
- The v0.2.0 maintenance history remains available. `main` is the stable source line after maintainer acceptance; subsequent adapter work should use a separate development branch until accepted. Retain the v0.1 baseline and historical release assets.
- `dev/v0.2.2-rev9-capability-contract` is the [single integration branch](docs/development/0.2.2-architecture-completion-roadmap.md#single-integration-line) for active 0.2.2 work. Keep the storage branch at `25c271ef` as the .50 reference. Version all new candidates in integration order.
- `release/v<manifest-version>`: immutable publication branch for each intended store version. Keep historical beta tags and assets unchanged.

## Staged production profiles

Follow the [delivery plan](docs/development/vault-v3-and-multi-provider-plan.md) for the development and migration sequence agreed on 12 December 2026. The [release requirements](docs/development/multi-provider-release-qualification.md) retain the 11 December public provider order. Build profiles determine package contents.

- Development/QA: include reviewed experimental adapters only in explicit test builds. Keep exact source commit, version, provider allowlist, permissions and test evidence.
- ChatGPT-only production: after rev.13–15 and Vault v3 acceptance, build from the same core with only ChatGPT registered, its host permissions/content scripts, and no executable additional-provider modules, routes or UI. Verify the packaged manifest, dependency closure, absence of extra host access and complete ChatGPT regression including background monitoring.
- Four-provider production: enable ChatGPT, Claude, Gemini and Grok only after each additional provider passes every mandatory gate (including opt-in automatic background monitoring) and ChatGPT parity is verified. Full optional parity is not required, but a failed/blocked/untested mandatory feature blocks publication. No separate public experimental adapter rollout.

The provisional targets are 0.2.3 for ChatGPT with verified v3 migration and 0.3.0 for the combined package. Use 0.2.3.x only if a separate ChatGPT-only correction is warranted. Exercise fresh installation, direct upgrade from the legacy v2 baseline, deferred migration and an existing active v3 Vault where applicable. Users may skip intermediate releases. Rehearse recovery with and without new v3 writes. Before submission inspect and test the exact runtime-only ZIP. Exclude unreviewed privilege expansion, dynamic remote code and alternate private runtimes.

The Chrome Web Store and GitHub Releases serve distinct audiences. Store 0.2.1 rev.2 (0.2.1.2) is the last single-provider legacy production build, as confirmed by the maintainer; GitHub v0.2.0.29 is the separately published stable developer reference. Version numbers need not advance in lockstep. Retain the exact source/build provenance for each channel; the historical 0.2.1.2 development note alone does not establish Store artifact identity.

### GitHub-only developer milestone

After scoped acceptance of the [12.12 contract-first architecture checkpoint](docs/development/0.2.2-rev12.11-12.12-contract-first-plan.md), the maintainer may separately approve a GitHub-only 0.2.2 developer snapshot. Disclose any unavailable residual legacy capabilities; this is not a full capture/job parity or production upgrade qualification. Record immutable source and tag, reproducible artifact, scoped regression and authenticated test evidence, and known limitations. Claude remains development/QA scope. Do not advance the Store version. The 12.13–12.17 work, rev.13–15, v3 migration and full ChatGPT qualification still precede the intermediate Store release.

## Chrome Web Store and GitHub

Store listing: https://chromewebstore.google.com/detail/chat-archive-exporter-bet/jpnelmkbbgpjfnpldfecjffhidffdpjb

1. Allocate a new monotonically increasing numeric `manifest.json` version for each new store upload. Preserve the release's source commit and record the human-readable revision in the release notes.
2. Run all Node regression suites, relevant browser fixture checks and authenticated user acceptance tests. Record actual results and limitations.
3. Update README, PRIVACY if applicable, and the [Store listing draft](CHROME_WEB_STORE.md). Verify the final functional claims, including optional cleanup only if supported and tested. Add `release-notes/v<manifest-version>.md`, update the changelog and README, and create `release/v<manifest-version>` at the exact intended release commit. The Publish extension release workflow checks the tag against the manifest and runs the full native regression. Unsuffixed version tags are normal releases; `-beta.N` tags remain pre-releases. It creates install, source, Store and regression-report assets. Do not edit existing release assets. Do not reuse tags or replace an already published release's assets.
4. Submit the matching `-webstore.zip` to the Chrome Web Store through the developer dashboard. Prefer that exact GitHub asset; record the commit, version and submission/approval status. The store approval step is manual and is not inferred from successful GitHub CI.
5. When the store version is actually published, verify that its numerical version corresponds to the GitHub release and record the confirmed status (and date, if known) in the release notes or release tracking documentation. If a version is already live and has no GitHub release, recover the exact submitted source/build before publishing the matching release; do not label an unverified reconstruction as identical.

For future Store submissions retain an immutable matching source/build record and corresponding release artifact. GitHub-only developer releases may be published independently and must not be interpreted as Store submissions. The existing 0.2.1.2 Store baseline is distinct from the stable GitHub reference; exact historical artifact reconciliation is a provenance task, not a prerequisite for the rev.12 developer release. Development test ZIPs need not become Store releases. Existing Beta 1 and Beta 2 releases remain available. The deliberate production-release decision was made for 0.2.0.29 on 2026-12-04. Existing beta releases retain their historical designations.

## v0.2.0 publication checkpoint (2026-12-02)

The maintainer reports RC3.1 (0.2.0.20) already live on the existing Store listing. RC4 (0.2.0.21) is an accepted field-test baseline with a minor Configuration refresh defect, not the final release. Complete the unified finalization milestone before the public release tag and submission. A PR may be opened as a draft while the work is in progress; do not bypass failing checks. Verify the exact historical submitted artifact before matching any missing RC3.1 GitHub release. Store listing editing and approval require publisher access.

## First stable release decision (2026-12-04)

On 2026-12-04 the maintainer accepted 0.2.0.29 as the first non-Beta release after authenticated field testing, including a complete account migration, with no reported blocking defects. The exact accepted runtime is commit `8436d84d1e3c9f29aefbffb6dcf80ebee8246ecf`; publication-only documentation/workflow changes do not alter it. Native regression remains 111/121 passed, ten historical failing suites, zero timeouts (GitHub Actions run 47184674802). This is an explicitly limited release decision for 0.2.0.29, not a claim of green CI, a deletion of tests, or permission to waive future release gates.

For this one release, the publishing workflow checks the accepted commit is an ancestor, that only explicitly permitted documentation and the publication workflow differ, and that all 121 suites run, with no timeout or failure outside the recorded ten-suite set. The regression workflow itself still fails on any failed test. The exception expires with this version; other releases require full native regression success. Release notes must retain the known limitations. The finalization checkpoint above is historical, not a claim that the outstanding items are complete.
