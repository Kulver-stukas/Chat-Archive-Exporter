# RES-0004 — Claude resource coverage and RESOURCE_DOWNGRADE

Mode: Provider API Research. Follow the existing five Sources and universal capability/evidence contract. CAE disabled during provider observations. Use designated test profile/account only; read-only observations and bounded probes, no new settings, provider mutations, downloads outside ordinary authorized access, Memory, secrets, raw HAR or production Vault. Do not change CAE or Vault. RES-0003 remains reserved for ChatGPT retrieval discrepancy.

## Objective

Determine why a previously verified resource-reference capture can be followed by a resource-reference downgrade for an otherwise unchanged or updated Claude conversation. Distinguish a true change, partial API response, unsupported representation, missing identity, ambiguous placement and decoder failure. Do not treat missing original bytes as missing references.

## Fixtures and evidence

QA-0015 reported one RESOURCE_DOWNGRADE in a two-chat manual Vault job (QA-0015 экспорт-фикстура and CAE QA-0014 disposable fixture test); the report did not identify which one. Determine exact conversation from sanitized manual job/monitor diagnostics supplied by maintainer, not from titles. If unavailable, compare both authorized fixtures without asserting the affected ID. Also use existing Disposable image generation for testing (test_image.png) and retained RES-0002 F1/F2 where accessible; no new generation required. Historical Tect Chat 0009 and Emergency drill vs. real emergency were repaired in QA-0011 and are optional controls, not presumed current conflicts.

## Research tasks

- Compare exact ordinary web detail response and CAE detail query variant (see providers/claude/api.js detailPath). Record message tree, current leaf, completeness/pagination/stop evidence and scoped resource arrays, tool/result types and placement IDs. No raw message contents except minimal synthetic fixture markers.
- Compare basic and detailed conversation reads, observed Wiggle list-files and ordinary UI file cards. Test confirmed read paths only; no speculative token/locator construction. Determine whether empty files/attachments arrays contradict visible file placements. Verify scope and distinguish empty, missing, null, invalid, unavailable and incomplete.
- Compare successive bounded reads of the same verified revision; identify instability in response shapes, tool-result visibility, native artifact links, missing reference identity and inventory availability. If provider revision changes during comparison, report separately.
- Produce field mapping into conversation completeness, resource-reference completeness, inventory coverage, representation and transfer outcome. Compare with prior CAE canonical and candidate coverage flags and warning codes using supplied redacted diagnostics only. The researcher observes evidence; developer evaluates decoder and Writer rules.
- Explain which evidence supports a genuine downgrade, which only supports incomplete discovery, and what is still unknown. Do not recommend setting completeness true, replacing archived originals or disabling protection without positive evidence.

## Deliverables

RES-0004-REPORT.md, capabilities.json (research evidence, not implementation status), adapter-mapping.md, evidence.json, test-matrix.md, provider-shaped sanitized fixtures and probes.md (all probe code also in Markdown). List exact capability IDs: conversation.read, inventory.resources, resources.originals, resources.extracted, resources.native_documents as relevant. Label OBSERVED/INFERRED/UNVERIFIED/UNAVAILABLE. Include reproducible route templates, status/content-type, safe field paths, scopes and coverage; redact identifiers and signed locators. Report blockers without trying to circumvent access controls. No automatic follow-up writes.
