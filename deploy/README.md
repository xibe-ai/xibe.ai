# Fully automated deploys — you only ever edit Markdown

The site redeploys itself. **You never run `./deploy.sh`, never touch the
server, never edit a version number.** Edit docs in `xibe-ai/xibe`
(`docs/website/*.md`), push, and the live site updates within seconds.

## Architecture

```
edit docs/website/*.md (xibe repo)  ──push──▶  GitHub
     or push site code (xibe.ai)                 │
     or publish an xibe release                   │  webhook (HMAC-signed)
                                                      ▼
                             https://xibe.ai/_deploy-hook
                                   │  nginx → 127.0.0.1:9099
                                   ▼
                         webhook.mjs  (systemd: xibe-deploy-hook.service)
                                   │  verify signature, debounce 3s
                                   ▼
                         autodeploy.sh  ──flock──▶  deploy.sh
                                   │                   ├─ sync-docs.mjs  (pull docs/website from xibe)
                                   │                   ├─ fetch-release / measure-stats / fetch-repo
                                   │                   ├─ next build → out/
                                   │                   └─ rsync → /var/www + reload nginx
                                   ▼
                         https://xibe.ai  (live)

  + xibe-deploy.timer  ──every 30 min──▶  autodeploy.sh   (self-healing backstop)
```

**Instant path:** GitHub webhook → listener → deploy. Reacts to a push in ~3 s.

**Backstop:** a systemd timer runs `autodeploy.sh` every 30 min regardless, so
even if a webhook is ever missed the site reconciles to the latest docs + live
GitHub data (version, sizes, stars) on its own.

Everything the site shows is refetched from GitHub on every deploy — nothing is
hardcoded. A new xibe release publishes → webhook (`release: published`) →
redeploy → the version badge updates itself.

## Components (all in this `deploy/` dir)

| File | Role |
|------|------|
| `webhook.mjs` | Zero-dep HTTP listener on `127.0.0.1:9099`; HMAC-verifies GitHub, triggers deploy. Watches `xibe-ai/xibe` (docs/website only) + `xibe-ai/xibe.ai`; also routes `1ay1/zero` to zero.xibe.ai's own deploy, and `xibe-ai/hand.xibe.ai` + `1ay1/hand` (docs, schemes, tags, releases) to hand.xibe.ai's. |
| `autodeploy.sh` | Headless deploy driver: `git reset --hard origin/master` → `deploy.sh`. `flock` prevents overlap; coalesces bursts. |
| `xibe-deploy-hook.service` | systemd unit for the webhook listener (always on). |
| `xibe-deploy.service` + `.timer` | 30-min backstop that runs `autodeploy.sh`. |

`deploy.sh` runs its install steps (web roots, nginx vhosts, the live
backend's unit, the stats token) through `sudo`, so the deploy user needs
passwordless sudo. A narrower grant listing each command used to live here;
it covered a third of what the script runs and was never what the box used.

The older `xibe-site-deploy.*` units + `scripts/redeploy-on-release.sh`
(release-tag polling only) are **superseded** by this webhook + backstop and can
be ignored.

## One-time server setup (already done on the production box)

For reference / rebuilding the box:

```bash
# 1. webhook secret (shared with the GitHub webhook config). Root's: systemd
#    reads it for the unit, and the listener keeps it out of what it spawns.
openssl rand -hex 32 | sed 's/^/WEBHOOK_SECRET=/' | sudo tee /etc/xibe-deploy.env >/dev/null
sudo chmod 0600 /etc/xibe-deploy.env && sudo chown root:root /etc/xibe-deploy.env

# 2. passwordless sudo for the deploy user
echo 'ayush ALL=(ALL) NOPASSWD: ALL' | sudo tee /etc/sudoers.d/ayush >/dev/null
sudo chmod 0440 /etc/sudoers.d/ayush && sudo visudo -cf /etc/sudoers.d/ayush

# 3. log dir
sudo mkdir -p /var/log/xibe-deploy && sudo chown ayush:ayush /var/log/xibe-deploy

# 4. systemd units
sudo cp deploy/xibe-deploy-hook.service deploy/xibe-deploy.service deploy/xibe-deploy.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now xibe-deploy-hook.service xibe-deploy.timer

# 5. nginx already proxies /_deploy-hook → 127.0.0.1:9099 (see xibe.ai.nginx)
```

## The GitHub webhooks (the only GitHub-side step)

Add the SAME webhook to **both** repos (`xibe-ai/xibe` and `xibe-ai/xibe.ai`):

- **Settings → Webhooks → Add webhook**
- Payload URL: `https://xibe.ai/_deploy-hook`
- Content type: `application/json`
- Secret: the value from `/etc/xibe-deploy.env`
- Events: **Just the push event** — plus, on the xibe repo, also check
  **Releases** (so a new release refreshes the version badge).

That's it. After the webhooks are added, the whole thing is hands-off forever.

## Observability

```bash
systemctl status xibe-deploy-hook.service     # listener
journalctl -u xibe-deploy-hook.service -f     # incoming webhooks
systemctl list-timers xibe-deploy.timer       # next backstop run
tail -f /var/log/xibe-deploy/autodeploy.log   # deploy log
curl -fsS http://127.0.0.1:9099/health           # → ok
```
