# QA cross-version fixture handoff

Mandatory for any assigned comparison between CAE builds. An assertion in a report is not a retained fixture. The developer specifies producer build, consumer build or planned gate, exact cases, required artifacts and expected comparison in the producer's assignment, not only in the consumer's assignment. Follow [operator scope](QA-operator-and-destructive-scope.md). Do not reconstruct a missing old fixture under a new runtime or relabel synthetic evidence as live evidence.

## Producer / before upgrade

Use named disposable test conversations in the designated test workspaces. Save through the assigned UI route and verify readback. Record exact observed manifest version and revision name; developer supplies commit/package identity when known. Record provider, workspace, conversation ID, branch identity when exposed, provider revision, capture route, job/transaction IDs, file paths, sizes, full SHA-256, timestamps and expected later invariant. Copy actual relevant Markdown, CSD and downloaded ZIP, extracted members where needed, before/after index rows, and corresponding receipt(s) to a separate evidence directory outside the active Vault. Preserve original bytes and record relative paths. For no-op, retain both samples even if identical; a checksum in the report is not a substitute. Retain the live test chat and its local file unmodified until the consumer case, except for explicitly planned edits. Never copy credentials, account/project Memory, private provider payloads or unrelated Vault records.

Provide a physical ZIP of that directory and `fixture-manifest.json` inside it. Suggested manifest:

```json
{
  "schema": "cae.qa.fixture-handoff.v1",
  "producer": {"qa": "QA-XXXX", "version": "0.2.2.xx", "revision": "rev.x", "commit": null, "packageSha256": null},
  "consumer": {"qa": "QA-YYYY", "version": "0.2.2.yy"},
  "fixtures": [{"id": "case-provider", "provider": "chatgpt", "workspaceId": "test-scope", "conversationId": "test-id", "providerUpdated": "ISO timestamp", "branchNode": null, "route": "current", "expected": "unchanged file and index; no new dialogue transaction", "artifacts": [{"role": "before-markdown", "path": "case-provider/before.md", "bytes": 123, "sha256": "64 lowercase hex characters"}]}]
}
```

Paths must be relative, non-traversing and unique; hashes refer to actual files, not descriptions. Include provenance evidence and relevant sanitized records with their own artifact entries. Unknown provenance is null, not invented. If a required artifact cannot be created or downloaded after the adaptive retry policy, list it explicitly in the manifest (not only the results matrix), mark that particular gate BLOCKED or NOT TESTED and continue other cases. Hash validation and fixture completeness are independent. Before upgrade validate the actual fixture counts, identities and intended transition; an incidental count mismatch may be resolved by adapting the consumer invariant, without modifying original evidence. Do not mark the handoff complete until physical artifacts and manifest have been checked. Use existing tools to compute SHA-256 on original bytes, not a decoded/reformatted string.

## Consumer / after upgrade

Verify manifest paths, size and SHA-256, compare producer version and fixture identity. Keep the immutable evidence directory separate from the active Vault; never restore its index/receipt files over live data. Read current Vault files and collect the same evidence after the operation. Compare according to the assigned route: exact byte identity for no-op and saved Markdown ZIP; content/coverage comparison for fresh provider exports; exact predecessor plus new revision for non-prefix replacement; sealed checkpoint and acknowledged result for retry. Record actual outcome independently of UI wording. Create the next handoff during the current run if required by the next gate.
