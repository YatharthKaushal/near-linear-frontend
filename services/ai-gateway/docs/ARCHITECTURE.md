# Architecture and decisions

## Request paths

**Coding clients** (Claude Code, Codex, Gemini CLI) → `relay.ts`. The relay is deliberately a thin
byte pipe: it forwards the path, query, unknown headers and body untouched, swaps only the credential
header, and streams the response back as it arrives. Usage is read from a *copy* of the stream, so a
metering bug cannot corrupt a response. Model rules (`allowedModels`, `deniedModels`, `rewrites`,
`degradeRewrites`) rewrite a request only when policy says so; otherwise the original bytes go out.
These clients speak one provider's protocol, so they are never moved to another provider.

**Flow agent** → `agent.ts`. A small provider-neutral chat shape. An alias such as `flow/balanced`
lists targets (provider + model); the first healthy one serves the request, and a failure before the
first text delta moves to the next key or provider. Cross-provider routing exists only here.

**Failover rule.** Only before the first response byte reaches the client. After that a failure ends
the connection (relay) or sends an `error` event (agent). Silently continuing on another key would
splice two different answers together.

## Credentials

* Provider API keys are sealed with a random per-secret data key (AES-256-GCM), and the data key is
  wrapped by `GATEWAY_MASTER_KEY`. The credential id and provider are bound in as associated data, so
  a sealed value copied to another row will not open. Rotating the master key re-wraps data keys
  without re-encrypting secrets.
* The API never returns a stored key. The list shows the last four characters only. Logs, errors and
  the audit trail are redacted (`log.ts`) and covered by tests.
* Personal gateway keys (`nhai_…`) are random 256-bit values; only the SHA-256 hash is stored, and
  the key is shown once at creation. They expire (default 90 days) and can be revoked at once.

## Who is allowed to do what

PMS has no token-introspection endpoint, so the console forwards the caller's session cookie to PMS
`GET /auth/me` (the same call the web app makes) and trusts the answer for 15 seconds. Admin rights
come from a role in `ADMIN_ROLES` or the attribute `ai:admin`; `ai:use` and `ai:audit:read` gate
creating keys / chatting and reading usage. Writes made with a session cookie must come from an
origin in `ALLOWED_ORIGINS`.

**Departure from the requirements doc:** FR-1 reused PMS personal keys for authentication. The gateway
issues its own keys instead, because PMS offers no way to verify a key from outside. The backend
changes that would let the two converge: an introspection endpoint, and the ability to create `ai:*`
attributes (`adminApi` cannot create them today).

## What is deliberately not built

* **Subscription pooling.** Anthropic's, OpenAI's and Google's terms bar routing other people's
  requests through a seat's login, and sharing or pooling seats. The vault refuses
  `sk-ant-oat…` / `sk-ant-ort…` tokens, JSON credential files and session tokens
  (`rejectNonApiKey` in `console.ts`). That check catches honest mistakes; it is not a security boundary.
* **Pass-through mode** (FR-23): forwarding each person's *own* seat token unchanged, never storing it.
  Written down but not built, pending written confirmation from each provider that it is allowed.
* **Phase 0 measurements** (usage per person on the current subscriptions) and the build-vs-adopt
  decision: the build assumes "build". Adopting an existing gateway (LiteLLM, Portkey, etc.) is still
  an open alternative for the relay half.

## Storage

SQLite (WAL) behind the `Store` interface. Tables: `credentials`, `flow_keys`, `settings`
(policy, prices, kill switch, team assignments), `budgets`, `usage_events`, `audit_events`. Usage
older than `USAGE_RETENTION_DAYS` is purged daily. Back up the database file *and* keep
`GATEWAY_MASTER_KEY` separately: the database is useless without it.
