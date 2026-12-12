# Vault Schema v2 — active-format design and initialization contract

Status: rev.7.2 activates v2 as the ordinary writer format in this test branch; authenticated browser UAT is pending. Rev.6 and rev.7.1 are historical implemented stages. This document supersedes the requirement to repair or convert v1 before v2 activation. No new permissions, providers or API endpoints.

## Directory layout

```text
Vault/
  .cae/
    vault.json
    providers/<provider>/<full-account-id>.json
    writers/<provider>/<full-account-id>/
    writers/<provider>/$registration/
  ChatGPT/
    Workspace_Example_User_Business_12345678/
      .cae/
        workspace.json
        containers.json
        chats.json
        resources.json
        sync.json
        preferences.json
        activity-manual.json
        activity-library.json
        transactions/
      Project_Name_abcdef01/
        _project.md
        _sources.md
        Existing chat [full-chat-id].md
        Sources/
      _Unassigned/
      _GPTs/
        GPT_Name_abcdef02/
      _Library/
        Generated/
        Uploaded/
      Deleted/
        Projects/
        Chats/
        GPTs/
        Library/
```

The provider name is stable. The workspace folder combines a human-readable label from verified-scope metadata, verified plan or known scope kind, and the first eight characters of its normalized full account ID. Project and GPT directories use their display label and the last eight characters of the normalized full ID. Extend colliding short IDs and check case-insensitive path collisions. Preserve Unicode NFC, normalize whitespace to underscores, replace forbidden filesystem characters and handle Windows reserved names. Short IDs are presentation only. Full IDs identify objects. Continue accepting Vault roots containing spaces. Original Source and existing chat basenames are retained by the migration plan; stale chat titles are review findings, not automatic renames. Do not invent paid plan labels: the legacy configuration may expose only scope type and user name, so Workspace rather than Business can appear as the type suffix. A missing label uses an explicit fallback; never derive identity from an arbitrary folder name.

## Planned authoritative files

| File | Schema identifier | Responsibility |
| --- | --- | --- |
| .cae/vault.json | cae.vault.v2 | schema_version=2 |
| .cae/providers/<provider>/<account>.json | cae.workspace-registration.v2 | independent provider/account registration and workspace prefix |
| workspace/.cae/workspace.json | cae.workspace.v2 | provider_id, account_id, identity/display fields, directory, prior locations, migration commit |
| workspace/.cae/containers.json | cae.containers.v2 | typed project/GPT IDs, display_name, directory_name, directory, short_id, previous_directories, evidence and lifecycle |
| workspace/.cae/chats.json | cae.chats.v2 | full conversation ID, typed container ID, actual path, title, remote revision, archive flag, committed bytes/hash |
| workspace/.cae/resources.json | cae.resources.v2 | logical resource ID, original/provider ID and placement, path, committed bytes/hash, lifecycle |
| workspace/.cae/sync.json | cae.background-config.v1 | opt-in configuration, enrollment baseline and monitoring state |
| workspace/.cae/preferences.json | cae.workspace-preferences.v1 | portable preferences; no handles, tokens or job payloads |
| workspace/.cae/activity-*.json | cae.workspace-activity.v1 | portable receipts; detailed jobs remain browser-local |
| workspace/.cae/transactions/ | cae.write-transaction.v2 | recoverable staged/verified/committed operations |
| .cae/writers/<provider>/<account>/ | cae.write-operation.v1 | scoped cooperative writer coordination; registration bucket is separate |

On v2 activation, the legacy global index becomes irrelevant to normal operation. Do not read, merge or update it as authority. Leave v1 files physically intact. Routine writes are workspace-local; the root registry is updated only for registration/identity changes under a separate short lock. Global summaries are rebuildable. The old dry-run JSON remains diagnostic evidence, not an executable migration contract.

Canonical identity is provider + account + type + stable full ID. Project attachment placements include the project ID. A shared resource can have separate retained placements. Canonical metadata keys are intended to use semantic roles; rev.7.2 retains some adapter-generated path keys inside the scoped resource index. Target roles: workspace:configuration, workspace:personalization, workspace:archive-report, library:inventory, library:download-report, project:<id>:project-metadata, project:<id>:source-inventory. Do not import legacy keys as authority. Never adopt an ambiguous identity automatically.

## Identity, revision, placement and lifecycle

A valid checksum does not prove that the file is in the correct folder or that a provider inventory is complete. For v2 initialization re-export rather than convert legacy paths. Later placement-only changes may move verified bytes without fetching the body. Distinguish remote unknown / observed / confirmed deleted / detached / superseded and local retained / missing / conflict / purged states; provider archive status is separate. Reserve previous paths and tombstones for rev.9; no new deletion behavior yet.

A legacy YAML header may lack project_id or contain an empty value while the source URL and ledger carry a project ID. Do not equate missing evidence with contradictory IDs. Prefer observed current-scope Chats metadata, requiring explicit container observation to infer removal, otherwise typed ledger, legacy fingerprint, or header evidence. Stale names and incomplete inventories are review findings; do not infer deletion from absence. No Memory or credential extraction. No chat bodies in the exported plan.

## Initialization and transition (rev.7.2)

Keep the same selected physical Vault root. Initialize the v2 root manifest and registry; register each verified workspace independently and create new combined-name directories. Do not require a clean legacy index, complete legacy journal, or executable conversion/rollback. The rev.6 dry-run is historical diagnostic evidence only. Do not automatically rename or delete legacy directories; v1 and v2 may coexist physically, but only registered v2 paths are active. Stop all old writers before starting the new version. Do not resume v1 pending jobs. Legacy claims do not acquire v2 authority. If a proposed path already exists without verified v2 identity, resolve or report the collision rather than adopt or overwrite it.

Reinitialize derived indexes and settings; monitoring is off until explicitly enabled. Re-export selected conversations, project metadata, obtainable original sources, Library inventory and assets, personalization and other already supported configuration from the verified provider. Re-download is acceptable; do not automatically start a bulk download on upgrade. Old bytes may optionally be reused only with verified identity and evidence, but a legacy importer is not required. Preserve local-only/remote-unavailable legacy assets untouched for later review.

All normal v2 readers and writers must use the same registry and workspace-local indexes (including manual, background, Library, configuration, preferences, activity and diagnostics). No dual writing. Full IDs, scope, file bytes, stale revision checks, basic transaction checkpoints and clear failure outcomes remain required. Initially serialize writes per workspace and separately serialize root registration. Separate workspace commits no longer contend on the old global index. A known tracked file mismatch is repaired by verified provider replacement or regeneration of extension-generated metadata; never treat mismatch as proof of user editing. If retrieval fails or identity is uncertain, retain the existing copy.

## Maintenance (rev.7.3, after activation)

Implement general index reconstruction, interrupted-write reconciliation, integrity inspection and internal garbage collection for v2, not v1. Use verified provider data, local originals/headers, scoped job and transaction evidence; treat missing settings as resettable and missing derived indexes as reconstructable. The initial maintenance barrier is Vault-wide, blocks all normal writes, drains active work and validates repair before resuming. Do not delete archive payloads or unresolved evidence automatically. Remote deletion detection and selective local archive cleanup remain rev.9. An optional legacy local-only import is not a prerequisite for active v2.

The rev.7.1 checked write boundary is a reusable implementation reference, not a commitment to legacy index compatibility. Historical v1 UAT reports and journals remain untouched.

## Optional external-tool compatibility (RC5)

A root `.obsidianignore` may be created once during authorized guarded workspace initialization, only when absent. It is not a control file, archive index, or authority. Existing contents are untouched. The file supplies gitignore-style paths for compatible Obsidian community plugins, not a native Obsidian integration. No `.obsidian` files are created or changed.

### Hierarchical service journals (rev.12.8)

[Vault service journals v1](docs/specifications/vault-service-journal-v1.md) extends the internal v2 service layer with versioned notebooks and immutable journal segments for Writer transactions. It preserves legacy packs and required loose evidence. This is a Vault v3 design component, not canonical v3 migration. Enable only after all participating writers/readers are compatible or stopped. Every future accumulating service stream requires an explicit compaction/retention policy.

### Rev.12.9 dialogue preservation evidence

The observed archive path can add a `capture_preservation_v1` frontmatter digest witness; older files remain readable and exact identical legacy captures need no rewrite. The guarded writer may retain an exact verified prior revision as indexed metadata in `_Snapshots/PreservedCoverage/<conversation-id-digest>/<sha256>.md` before advancing positively newer complete dialogue with optional evidence loss/uncertainty. These are historical evidence, not additional active conversations. See `docs/specifications/dialogue-coverage-v1.md`. No automatic deletion of unique evidence or Vault v3 activation.
