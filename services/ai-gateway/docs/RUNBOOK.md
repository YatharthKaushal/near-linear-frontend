# Runbook

## 1. Deploy

1. Pick a host. It needs outbound HTTPS and a stable address if you want the static-IP story (§2).
2. `cp .env.example .env`, run `npm run gen-key`, paste the result into `GATEWAY_MASTER_KEY`, set
   `PMS_ORIGIN`, `ALLOWED_ORIGINS` (the PMS web origin), `PUBLIC_BASE_URL` (this gateway's public URL).
3. Put TLS in front (Caddy, nginx or a load balancer). The gateway speaks plain HTTP. Turn off response
   buffering for streams: nginx `proxy_buffering off;`, and a read timeout of at least 10 minutes.
4. Run the container (`Dockerfile`, `deploy/docker-compose.example.yml`) or `npm start`. Mount `/data`
   on durable storage.
5. In the PMS web app's environment set `AI_GATEWAY_ORIGIN` to the gateway's *internal* URL so the
   `/api/ai/*` rewrite can reach it.
6. Check `GET /healthz` (process up) and `GET /readyz` (database reachable, which providers have a key).

The Dockerfile and compose file have **not been built or run** in the environment this was written in
(no container runtime was running). Build once and fix anything before depending on it.

## 2. Static egress IP

Providers see the address the connection leaves from. Two supported shapes:

* **Gateway itself on a host with a fixed address** (elastic IP, reserved IP). Leave `EGRESS_PROXY_URL`
  unset. Simplest.
* **Gateway anywhere, egress through a forward proxy that owns the address.** Run Squid
  (`deploy/squid.conf`) on the fixed-address host, or use your cloud's NAT gateway, and set
  `EGRESS_PROXY_URL=http://proxy-host:3128`. The config only allows HTTPS `CONNECT` to the three
  provider hosts and only from the gateway's network.

Then set `EXPECTED_EGRESS_IP` to the address you were given. The gateway checks it at boot (a mismatch
is logged at error level) and **Settings → AI & Agents → Check egress** shows the address a provider
would see.

Cloud-region note: a static IP does not make provider traffic "private"; it is an address you can
allow-list and that stays the same when the gateway moves. Anthropic, OpenAI and Google may still
rate-limit or flag an address by volume, which is one more reason to keep to API keys and normal use.

Not done here: provisioning the IP or the host. That depends on where you decide to run this.

## 3. First setup

1. Sign in to PMS as an admin → Settings → AI & Agents.
2. Add the provider API keys (one per provider at minimum; two or more per provider gives failover).
   Click **Test** on each: it calls the provider's free model-list endpoint.
3. Set **prices** for the models you use (the gateway ships with none, because list prices change and
   a wrong number silently skews every budget). Until a model is priced its requests are counted but
   not costed.
4. Set budgets and the routing aliases. Add team assignments if you want team budgets.
5. Ask one person to create a key under Settings → AI access and use it from Claude Code. Watch Usage.

If PMS roles are not available yet, use `ADMIN_BOOTSTRAP_TOKEN` and the `x-gateway-admin-token` header
for steps 2–4, then remove it.

## 4. Routine operations

| Task | How |
| --- | --- |
| Someone leaves | Revoke their keys (Settings → AI access → all keys) or add them to the kill switch |
| Provider key leaked or revoked at the provider | Create a new key at the provider, **Rotate** it in the gateway (same entry), then revoke the old one at the provider |
| Pause everything | Kill switch → global (people see your message) |
| Pause one provider | Kill switch → provider |
| Rotate `GATEWAY_MASTER_KEY` | Put the old value in `GATEWAY_MASTER_KEY_PREVIOUS`, the new one in `GATEWAY_MASTER_KEY`, restart (secrets are re-wrapped at boot), then remove the previous value |
| Backup | Copy `gateway.db` (use `sqlite3 gateway.db ".backup out.db"` while running). Store `GATEWAY_MASTER_KEY` separately |
| Provider shows `auth_failed` | The provider rejected the key. Fix at the provider, rotate, **Test** |
| A key keeps cooling down | It is being rate limited by its own provider plan; add another key or lower usage |
| Upgrade | Deploy the new build. Schema migrations run at start (`PRAGMA user_version`) |

## 5. What to watch

* `egress address does not match EXPECTED_EGRESS_IP` in the logs: the proxy or NAT changed.
* Rising `unpriced` requests on the usage page: a new model needs a price.
* Many `upstream_429` outcomes: a plan's rate limit is the bottleneck.
* `provider key could not be opened`: wrong `GATEWAY_MASTER_KEY` for this database.

## 6. Not verified yet

This was developed against mock providers. It has **not** been run against the real Anthropic, OpenAI
or Google APIs, nor against real Claude Code or Codex sessions. Before rolling out: with one real key,
run a Claude Code session and a Codex session through it and confirm streaming, tool use, prompt
caching (`cache_read` shows up in Usage) and `count_tokens` behave. The protocol assumptions that
matter most: Claude Code sends `Authorization: Bearer` or `x-api-key` plus `anthropic-version` /
`anthropic-beta`; Codex uses `wire_api = "responses"`.
