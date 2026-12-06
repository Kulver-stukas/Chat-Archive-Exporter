# Common Archive Jobs -- rev.7 Beta (0.2.2.17)

Baseline: rev.6, commit eb3c32e41a4c68831da4f8d5c1980fc84c36b5bf. Maintainer accepted the export UAT and reported Claude IDLE while ChatGPT required Vault reconnection.

## Ownership and contracts

Provider adapters expose scoped read operations, identity verification and observation capabilities. The common runtime owns serial execution, first/earliest/last wake policies, exact/periodic alarm reconciliation, eligible-row ordering, Retry-After calculation and isolated lifecycle dispatch. The archive host accepts extension-UI commands with explicit provider and workspace, and preserves older wire aliases. Content scripts cannot start/cancel arbitrary jobs. Existing manual, sync, Library and snapshot phase policies remain behind the host: this avoids changing durable checkpoints during an upgrade. Existing Writer guards, locks, verification, exact directory checks and local edit protections remain authoritative.

## New partial catalog lane

A deliberate manual inventory with a connected Vault creates a persisted job. If requested, a successful baseline enables a five-minute metadata recheck; a baseline belongs to its pinned directory. The scheduler survives suspension, chooses due work, observes rate-limit cooldowns, and permits explicit stop or recovery. A stop fences new commits; a commit already begun finishes through the Writer. Catalog merges retain previous records and require observed coverage. Partial omission never means deletion. Only metadata is collected automatically. Original/extracted files still use explicit existing resource export. Current known Claude coverage: owned active project sources and observed artifact pages; chat attachments and conversation files require chat traversal, native Frame revisions remain unresolved. A single scan is bounded by the existing transport deadline and catalog limits; it does not enumerate an unverified complete Library.

## Access and status

Startup probes the actual pinned handle for enabled polling workspaces without prompting or changing the pin. Current scoped permission is projected over saved idle state for Vault consumers. Missing/denied/prompt grants produce ATT, not IDLE; manual-only downloads need no Vault. Reconnect restores the exact pinned directory and leaves active job cursors, enrollment and server delays intact. Catalog status is available in Monitor, Widget and toolbar. Unknown observations remain unknown.

## Remaining implementation boundaries

This is common execution infrastructure, not a single complete archive state machine. ChatGPT detailed Library, sync/spool and manual delivery phases retain established behavior; Claude ordinary downloads remain UI-driven. Cross-lane server cooldown coordination, portable activity receipts, universal UI commands and full remote lifecycle/Trash parity remain open. No Vault or public CSD migration; no new permissions or Memory retrieval. See the updated legacy audit and backlog.
