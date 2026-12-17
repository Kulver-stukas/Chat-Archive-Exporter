# 0.2.2.71 / rev.12.14 — Storage Contract candidate
17 December 2026. Development build; no release.

## Typed storage
The common archive storage module now owns a backend registry and scoped typed
artifact port alongside the existing dialogue policy. A backend must positively
declare lossless typed support and predecessor retention. Binding includes
provider, workspace and observation namespace (including a share publication),
not merely the signed-in viewer. Artifact-kind knowledge does not request bytes
or establish acquisition support. The existing V2 dialogue backend registers
through the common registry; it does not claim general composite-artifact storage.
No changes to Vault v2 paths, schema, document formats or provider acquisition.

The typed port uses the existing artifact-observation/CSD codec. Scoped readback
validates the whole record digest and binary payload SHA-256 and size. Explicit
artifact references are resolved by typed identity and exact revision; no
automatic web requests, owner fallback or cross-scope resolution. Missing,
corrupt, unsupported and cyclic targets are separate bounded gaps. Coverage,
content identity and dependency verification remain independent. Publication
checks the expected predecessor and requires the backend to retain its older
revision; readback checks committed bytes. Required unknown rules block
dependent operations. Optional unknown elements remain opaque. Comparison
uses a versioned ordered dependency manifest, not the visible projection.

The registered synthetic GEM-A4 backend exercises actual admitted fixture records
and the shared contract. This is not a live Gemini adapter or real v3 acceptance.
Full responsive-layout normalization/deduplication, output renderer and selection
qualification, lifecycle and cold durable v3 backend, independent backend trial,
additional exact dependency/fault scenarios and compatibility gate remain open.
Do not describe this candidate as final closure of G06/G07 or rev.12.14.

## C19 — checkpoint identity
A stored chat monitoring checkpoint can predate physical root pinning. Diagnostic
state distinguishes absent pin, pin/binding read error and failed comparison.
Pause remains available from saved enabled state even when an edited checkbox is
unchecked, and does not require an identified Vault. Never write a pause receipt
or start background mutation without a pin. Changing/disconnecting an idle
binding never manufactures a new pin for retained work. An unpinned checkpoint
can remain quarantined even if the workspace is disconnected.

In Settings on verified ChatGPT workspace, with monitoring paused, the
**Verify original checkpoint Vault** action uses the shared extension dialog. The
operator must attest to the physical original; exact copies cannot be identified
from contents. Under writer/admission guards, compare registered workspace,
prefix, original date/cutoff, policy, verified archive seed and retained mirror index generation where available. Reject missing
or mismatching evidence and existing pin. Only retain the identity on success.
No automatic enable, no reset or re-enrollment. Same-policy resume retains queue,
pending state, history, conflict buffer and original date; explicitly changing
enrollment is a distinct action. Library monitoring remains independent, and
its enabled state is explained if it blocks a Vault change.

## C20 — large loose journal
The scoped storage writer uses deterministic roster pages of 256 entries,
persisted locally by native root identity, provider, workspace, prefix and mode.
Snapshot roster length is capped at 100,000. Read-only diagnostic and explicit
repair have separate cursors. Each page validates receipts and re-reads exact
data/index/receipt evidence under the existing writer guard before repair.
At most 20 repairs per page; revisit that page if the budget is reached. Invalid
or ambiguous records remain untouched; no payload deletion or implicit
compaction. Completion re-enumerates the names; a changed roster requests a
fresh pass, and even an unchanged roster is not proof of a consistent live
snapshot. Diagnostic reports accumulate bounded unresolved samples and counts
and explicitly mark non-snapshot coverage. UI review runs bounded pages/time
and asks the operator to continue after the budget. Closure/reload retains cursor.

The existing fail-closed full-scan callers (migration, Trash and unique
interrupted-receipt lookup) still require complete evidence. Cross-page
supersession matches are not inferred; exact index/current-data proof or a
positively verified same-page successor can repair; otherwise retain unresolved.
Existing journal compaction and history readers are unchanged. No new automatic
compaction or modified claim ownership.

## Qualification
Use QA-0038 and existing QA-0036 C19/C20, QA-0037 residuals and GEM-A4.14.
Native automated and CI results are distinct from the field gate. Test only
disposable, verified roots; do not run a destructive replay or repair in an
actual working Vault. No release, schema migration or new provider enablement.
