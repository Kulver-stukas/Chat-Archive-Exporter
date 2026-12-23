# RES-0022 E/F · Findings for the post-.81 plan

23 December 2026. Anonymized findings from the two reports, 28 E rows, 25 F rows and 19 alias observations. The alias table is a second view of F. Do not add it to the scenario count. See [A–D](results-A-D.md) and [follow-up work](../RES-0023/README.md).

## E · Historical v2, not an .81 v3 population estimate

| Provider | Regular + targeted chats | Chats with gaps | Objects without a marker | Missing reply cases |
| --- | ---: | ---: | ---: | ---: |
| ChatGPT | 9 + 5 | 6/14 | 9/18 | 2/14 |
| Claude | 8 + 6 | 11/14 | 48/72 | 0/14 |

The read-only sample spans multiple capture contracts. E had 9 PASS, 16 PARTIAL, 2 FAIL and 1 UNVERIFIED. No chat-level local file copies were found. Project sources were present separately. Of 28 chats, 26 had matching update timestamps, one changed, one was unavailable (404). A timestamp is not proof of historical byte identity. E classified 18 ChatGPT and 70 Claude objects as needing network access, two Claude objects as inline. Listing and sampled byte checks do not imply a complete verified recovery.

- DEF-E-01 (#64). E-GPT-13 (one prompt, no response) and E-GPT-06 (three prompts, two responses) lost an image-only turn. Independent .81 fixtures reproduced two risks. A tool image without the tested title or dalle signals can disappear before projection. Recognized results can be marked selectionOnly/legacyOmitted and skipped in Readable. Do not infer the exact old writer failure or expose all tool activity.
- E-CLD-07 accounts for 44 of 48 unmarked Claude observations. Classify user-facing results separately from intermediate container files. Eight upload mirrors and nine equal-size output candidates are not 17 proven duplicate objects. One repeated byte sequence saved 13 bytes in the sample calculation. Same-name, same-size CSVs also differed.
- Cost of the measured read-only pass was 44 ChatGPT and 50 Claude requests. Provider JSON plus probes were 20,162,258 and 2,549,341 bytes respectively. No bulk backfill budget follows from this targeted sample.

## F · Catalog evidence and limits

13 PASS, 8 PARTIAL, 3 FAIL, 1 BLOCKED. Alias observations: six object matches, two bytes-only, eleven with no established match level. Zero exact-version matches. Gemini and Grok were outside this run.

- ChatGPT reuse retained the original source message while the same file ID appeared in another message. Project Sources may be absent from a complete Library view. One point lookup took 1 request and 1,351–1,468 bytes versus 2 requests and 39,253 bytes for the measured listing. The second profile's first page was not exhaustive. No general immutability or population-wide savings established.
- Claude exposed chat-scoped containers on the tested profiles. Lack of a verified global file route does not prove none exists. F4-CLD-DOC-EDIT (#66) returned a current 364-byte file after two edits of a 182-byte source at the same path. Earlier content was visible in authoring evidence. Branches can share a container. This is a provider constraint with archival consequences.
- DEF-F-01 (#62). Synthetic conflicting Project Source keys silently favored file_id. DEF-F-02 (#65). Synthetic equal IDs and metadata from two accounts merged placements without identityConflict. The common helper lacked enforced scope. Live cross-account exposure was not established. Verify display metadata invariance as well as conflict flags.
- F4-GPT-CANVAS was blocked by availability and read-only boundaries. This remains separate from C1-GPT-20 (upload quota). Retain both limitations without rerunning passed controls.
