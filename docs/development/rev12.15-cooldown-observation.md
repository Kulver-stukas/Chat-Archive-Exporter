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

## Worker transport checkpoint

The read-only bridge now preserves Retry-After as well as the HTTP class.
A shared Worker-side admission gate records the longest deadline in
`chrome.storage.local`, across archive RPC clients and Worker restarts.
A gate rejection does not become a new observation. Cancellation and source
close remain available; local staged writes do not pass through the network
gate. A failed durable update blocks access until it can be persisted in the
same Worker; a storage failure followed by Worker destruction cannot guarantee
persistence. No credentials, request arguments, URLs or remote error text are
recorded. Current wire evidence does not identify rate-limit scope: the
conservative fallback is provider-wide, independent of other providers.
This is not yet account-specific admission or a replacement for the legacy
lane deadlines. Direct non-Worker reads require separate qualification.

Disabling a previously accepted polling or Library-monitoring policy through
the trusted UI command does not need provider authentication. Activation
still requires it. The polling pause signals a stop before waiting for its
existing serial lane and survives restart. Disabling monitoring is not a
cancellation of separately accepted manual inventory. This change does not
implement the shared Apply draft/transaction, persistent stop intent before
an interrupted acknowledgement, or bounded local drain. UI entry points
must still be aligned with the new service-level semantics.
