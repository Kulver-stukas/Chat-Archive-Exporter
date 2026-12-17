# rev.12.15 — provider cooldown observation and effective status

Both HTTP adapters now preserve the HTTP cooldown class and Retry-After
delta/date. Claude propagates cooldown through optional inventory catches
and original transfer; it does not issue further same-tab requests until
eligible. ChatGPT retains the strongest observed deadline, stops on 429,
reports the original transient status after retry exhaustion and checks
cooldown before fresh session requests. Short foreground 5xx retry remains
bounded and caller-cancellable. No token, URL or credential is persisted.
Unknown cooldown scope is conservatively tab/provider-local here.

The common read-only status contract identifies Library-only, Chat-only,
combined, all-off and unknown controller state in the Widget, without
inferring Chat monitoring from aggregate IDLE.

These corrections are not the durable common workspace/provider cooldown
gate or the single monitoring Apply transaction. Existing lane deadlines
are still independently persisted. Those gates and background integration
remain required before a numbered .72 candidate.
