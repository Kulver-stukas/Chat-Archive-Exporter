# rev.12.15 — durable manual typed dialogue (development checkpoint)

The existing manual scheduler now recognizes an explicitly accepted single
typed dialogue on a separately initialized development root. The internal
`submitTyped` entry is not a worker-message/UI path. No ordinary V2 job
selects it, no automatic capture or migration is enabled.

The existing manual IndexedDB stores atomically pin job and handle, stage
and checksum, and verified receipt and completed progress. Stage release
follows acknowledgement; stop with pending evidence pauses and retains
the handle, stage and intent. Retry reuses the same intent and exact stored
bytes, including after a recorded receipt or a worker restart. Physical
root identity and scope checks precede any provider body read. V3 does
not enter V2 prefix/openStore or acquire a second writer. Unknown backend
jobs remain in review before any legacy operation, including snapshot jobs.

Qualification: both provider-normalized fixtures, real manual controller
and deterministic IDB/FSA mocks, interruption after physical receipt,
wrong handle refusal, stop/retry, no reacquisition and exact acknowledgement.
Native browser gate exercises actual OPFS and IndexedDB handle cloning,
stage replay across pages and exact receipt readback. No production root or
provider account tested. The typed job is dialogue-only; complete
workspace metadata/originals, explicit production admission/scope binding,
automatic background controller, common monitoring Apply and cooldown,
safe output relocation and scale/terminal-proof qualification remain open.

Native CI follow-up: an acknowledgement succeeded, but the staged entry
remained. The stored bridge incorrectly treated the release callback's
checksum string as an object. Corrected the callback and require stage
release before generic controller cleanup in the mock and native gates.
