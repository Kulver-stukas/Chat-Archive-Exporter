# QA assignment register

The [mandatory QA handoff rules](QA-operator-and-destructive-scope.md) require a separate versioned Markdown document for every issued QA task, including follow-ups. This is an assignment index, not an acceptance report.

## Recovered historical assignments and current handoff

| ID | Assignment | Provenance / disposition |
|---|---|---|
| QA-0039 | [Vault V3](QA-0039-Vault-V3.md) | .72 operator PASS S01–S06. Windows follow-up S07. |
| QA-0040 | [Unified monitoring](QA-0040-Unified-Monitoring.md) | .73 S01–02 FAIL, S03–06 PASS, S07 Windows PASS and Linux CI verified. |
| QA-0041 | [Shared commands](QA-0041-Shared-Commands.md) | .74 S01 and S04 failed, S02–03 and S05–06 passed. Follow up BUG-03–05. |
| QA-0042 | [Working Vault](QA-0042-Working-Vault.md) | .75 S05 failed, S07 UI blocked, S10 Linux 229/230. See [RES-0015](../research/RES-0015-Claude-Working-Vault.md) and [HUM-0001](HUM-0001-Working-Vault-Recovery.md). HUM-0001 passed. [Follow-up](0.2.2.76-acceptance.md). |
| QA-0043 | [Readable Vault](QA-0043-Readable-Vault.md) | .76 field acceptance pending, [RES-0016](../research/RES-0016-ChatGPT-inline.md), [HUM-0002](HUM-0002-Storage.md). |
| QA-0044 | [Background archiving](QA-0044-Background.md) | .77 pending, [RES-0017](../research/RES-0017-Uploads.md), [HUM-0003](HUM-0003-Storage.md). |
| QA-0048 | [Parity](QA-0048-Parity.md) | .81 pending, RES-0021, HUM-0007. |
| QA-0047 | [Reconciliation](QA-0047-Reconciliation.md) | .80 Drive generation 1 conflict FAIL, RES-0020, HUM-0006. |
| QA-0046 | [Rebuild and adapters](QA-0046-Rebuild.md) | .79 field pass with scope gaps, RES-0019A–D, HUM-0005. |
| QA-0045 | [Adapter trial](QA-0045-Adapters.md) | .78 Grok FAIL, [RES-0018](../research/RES-0018-Visible.md), [HUM-0004](HUM-0004-Replica.md). |
| QA-0001 | [QA-0001-MCP-Capability-Test](QA-0001-MCP-Capability-Test.md) | Issued MCP/functional QA instruction recovered from conversation export; historical only. |
| QA-0002 | [QA-0002-Native-Side-Panel-Capability](QA-0002-Native-Side-Panel-Capability.md) | Issued MCP/functional QA instruction recovered from conversation export; historical only. |
| QA-0003 | [QA-0003-Two-Provider-Functional-Smoke](QA-0003-Two-Provider-Functional-Smoke.md) | Issued MCP/functional QA instruction recovered from conversation export; historical only. |
| QA-0003B | [QA-0003B-Export-Verification-and-Target-Recovery](QA-0003B-Export-Verification-and-Target-Recovery.md) | Issued MCP/functional QA instruction recovered from conversation export; historical only. |
| QA-0003C | [QA-0003C-Local-File-Access-Capability](QA-0003C-Local-File-Access-Capability.md) | Issued MCP/functional QA instruction recovered from conversation export; historical only. |
| QA-0003D | [QA-0003D-Claude-Selection-Stability](QA-0003D-Claude-Selection-Stability.md) | Issued MCP/functional QA instruction recovered from conversation export; historical only. |
| QA-0024A | [QA-0024A-Dialogue-Coverage-and-Write-Economy](QA-0024A-Dialogue-Coverage-and-Write-Economy.md) | Issued 0.2.2.46 instruction recovered from conversation export; two private fixture IDs replaced with aliases. |
| QA-0021 | [Unified Archive Execution](QA-0021-Unified-Archive-Execution.md) | Five original steps recovered from the rev.12.6 repository document. |
| QA-0025 | [Transaction Lifecycle & Write Economy](QA-0025-Transaction-Lifecycle-and-Write-Economy.md) | Executed with runtime label 0.2.2.47; exact provenance unverified. [Sanitized review](QA-0025-Results-Review.md); partial, not acceptance. |
| QA-0025A | [Targeted rev.12.10 acceptance](QA-0025A-Targeted-Rev1210-Acceptance.md) | Follow-up protocol revised after blocked starts: begin on the confirmed installed runtime; CI/provenance belongs to the developer, not the tester. |
| QA-0026 | [Contract Capture & Download](QA-0026-Contract-Capture-and-Download.md) | .49 field evidence reviewed. Selected export and ZIP checks are positive within the tested scope. Remaining cases continue in QA-0026A. |
| QA-0026A | [Capture, coverage and selection](QA-0026A-Capture-and-Selection.md) | Executed on .51; 9 PASS (A01 installed-version smoke only), 2 FAIL (A04), 3 NOT TESTED. Review recorded in rev.12.11.3. |
| QA-0026B | [Selection Semantics](QA-0026B-Selection-Semantics.md) | .52 executed; tested selection semantics passed, Claude B04 not tested due to UI divergence; operator confirmed. |
| QA-0026C | [Current Selection Stability](QA-0026C-Current-Selection-Stability.md) | .53: C01–C04 PASS, Claude B04 accepted. [Sanitized evidence review](QA-0026C-Results-Review.md); full release acceptance remains open. |
| QA-0027 | [Storage Command](QA-0027-Storage-Command.md) | .54 executed; MIXED, scoped functional acceptance. [Results review](QA-0027-Results-Review.md): both providers' Current/update and panel-close continuation, scoped Selected/Download evidence; pending-job restart, upgrade, historical A and clean no-Vault remain open. |
| QA-0028 | [Vault v2 Compatibility](QA-0028-V2-Compatibility.md) | .55 executed, MIXED. [Results review](QA-0028-Results-Review.md): verified old files, Claude PASS; ChatGPT Current witness-only rewrite FAIL (reproduced on .54/.55). Retest via 12.12.4; historical graph, local ZIP, upgrade and pending work remain open. |
| QA-0029 | [Writer Admission](QA-0029-Writer-Admission.md) | .56 executed, MIXED. [Results review](QA-0029-Results-Review.md): W02 and fresh Selected passed; W03 ChatGPT FAIL; predecessor/recovery/upgrade and local ZIP remain open. |
| QA-0031 | [Recovery & Backend Qualification](QA-0031-Recovery-Backend-Qualification.md) | Executed, partial. [Review](QA-0031-Results-Review.md): valid Claude edit, ChatGPT append misclassified as edit, both Current no-op; remaining gates open. |
| QA-0031A | [Targeted Recovery Retest](QA-0031A-Targeted-Recovery-Retest.md) | Executed, scoped functional pass with residual gates; [review](QA-0031A-Results-Review.md). A07a existing disconnected Vault and A07b clean profile separate; no rollback. |
| QA-0030 | [Verified Storage Status](QA-0030-Verified-Storage-Status.md) | Executed .57; [QA-0030A review](QA-0030A-Results-Review.md), scoped pass with open cases. |
| QA-0032 | [Provider Contract](QA-0032-Provider-Contract.md) | Assigned on .59 candidate; adaptive outcome-based execution and physical handoff. |

Existing QA-0004–QA-0020 and QA-0022–QA-0024 documents are retained without rewriting. See the directory for the original individually numbered files.

## Outstanding historical recovery

- QA-0011: execution and result are referenced in the historical QA conversation, but the original standalone instruction was not available in the retrieved export (the link to the original document has no recoverable body). Do not reconstruct a purported original from the subsequent report. Recover the exact assignment from its original source if available.
- Other unrecorded continuations: if discovered, archive their actual issued instructions as separate documents; absence of a numbered file is not proof that a run was issued or performed.

For historical records, preserve the original target and test criteria. A restored protocol grants no authority to run tests now.
