#!/usr/bin/env bash
# Deploy the xibe.ai site. Safe to re-run. Run from anywhere.
# The analytics dashboard (GoAccess) lives in /var/lib/goaccess/html and the
# Umami stack runs in Docker, so neither is touched by this deploy.
set -euo pipefail

PROJECT="/home/ayush/projects/agentpp-site"
WEBROOT="/var/www/xibe.ai"
DOMAIN="xibe.ai"

echo "==> Building static site"
cd "$PROJECT"

# Clean stale build artifacts before every build. Next's static-export step
# intermittently fails with an ENOENT rename/open under .next/export or
# .next/server/pages (500.html / *.nft.json) when a previous build's .next is
# reused. A pristine .next makes the build deterministic — critical for the
# HEADLESS autodeploy path, which otherwise fails silently and leaves the old
# site live. Cheap: a cold Next build here is ~40s regardless.
rm -rf "$PROJECT/.next" "$PROJECT/out" "$PROJECT/node_modules/.cache" 2>/dev/null || true

echo "==> Syncing docs from the xibe repo (docs/website/*.md)"
# Pulls the docs source of truth out of xibe-ai/xibe into content/docs/ and
# regenerates the frontmatter-derived sidebar (lib/docs-nav.generated.ts).
# Fetches from GitHub (or an explicitly named checkout; never an implicit
# sibling, which goes stale). Never fails
# the deploy — falls back to the committed content/docs on any error.
node scripts/sync-docs.mjs || echo "   (docs sync skipped; using committed content/docs)"

echo "==> Syncing site content from the xibe repo (blog + SEO pages)"
# Pulls blog posts + compare/guides/alternatives landing pages out of
# xibe-ai/xibe (docs/website/content/) into content/. Same source resolution +
# never-fails contract as sync-docs. Makes the xibe repo the single source of
# truth for ALL site content — the site is a pure rendering runtime.
node scripts/sync-content.mjs || echo "   (content sync skipped; using committed content)"

echo "==> Syncing CHANGELOG.md from the xibe repo"
# Pulls CHANGELOG.md → content/changelog.md for the /changelog page. Same
# never-fails contract as the other syncs.
node scripts/sync-changelog.mjs || echo "   (changelog sync skipped; using committed content/changelog.md)"

echo "==> Syncing static pages from the xibe repo (xibe.ai/paste)"
# Pulls docs/website/static/* (pages xibe itself generates, like the
# images-as-text page) into public/. Same never-fails contract.
node scripts/sync-static.mjs || echo "   (static sync skipped; using committed public/)"

echo "==> Syncing xibe's colour schemes (the site's theme picker)"
node scripts/gen-themes.mjs || echo "   (themes sync skipped; using committed public/themes.json)"

echo "==> Measuring the real xibe binary (size + cold-start)"
# Regenerates lib/stats.generated.ts so the site's numbers always match the
# binary that's actually installed. Never fails the deploy if the binary is
# absent — it just keeps the last committed measurement.
node scripts/measure-stats.mjs || echo "   (measurement skipped; using committed stats)"

echo "==> Capturing real command output for the docs (run blocks)"
node scripts/capture-output.mjs || echo "   (capture skipped; using committed lib/captured.generated.json)"

echo "==> Fetching the latest GitHub release (version + per-platform sizes)"
# Regenerates lib/release.generated.ts from the Releases API. Never fails the
# deploy on a network error / rate-limit — keeps the committed release data.
node scripts/fetch-release.mjs || echo "   (release fetch skipped; using committed data)"

echo "==> Fetching GitHub repo stats (stars + forks)"
# Regenerates lib/repo.generated.ts from the repo API. Never fails the deploy
# on a network error / rate-limit — keeps the committed repo data.
node scripts/fetch-repo.mjs || echo "   (repo-stats fetch skipped; using committed data)"

# Next's static export intermittently dies at its last step (ENOENT renaming
# .next/export/*.html, a webpack cache pack, or a manifest) and leaves no
# out/index.html. Retry once from a pristine tree, and never sync an
# incomplete export over the live site.
build_ok() { [ -f "$PROJECT/out/index.html" ] && [ -f "$PROJECT/out/sitemap.xml" ] && [ -d "$PROJECT/out/docs" ]; }
for attempt in 1 2; do
  if npm run build && build_ok; then break; fi
  if [ "$attempt" = 2 ]; then echo "!! build failed twice — leaving the live site untouched" >&2; exit 1; fi
  echo "==> build failed (attempt $attempt); retrying from a clean tree"
  rm -rf "$PROJECT/.next" "$PROJECT/out" "$PROJECT/node_modules/.cache" 2>/dev/null || true
done

echo "==> Checking links"
# A renamed heading in the docs repo breaks every link to it. Reported here
# (and in the deploy log), never fatal: a dead anchor must not hold a release.
node scripts/check-links.mjs || echo "!! dead links above: fix them in the docs (xibe-ai/xibe docs/website)"

echo "==> Pre-compressing static assets (gzip) for gzip_static"
# Build .gz siblings for the hashed, long-cached assets so nginx can serve
# them with zero per-request CPU. Skips already-tiny / already-compressed files.
find "$PROJECT/out" -type f \
  \( -name '*.js' -o -name '*.css' -o -name '*.html' -o -name '*.svg' \
     -o -name '*.json' -o -name '*.txt' -o -name '*.xml' -o -name '*.webmanifest' \) \
  -size +1024c -print0 | while IFS= read -r -d '' f; do
  gzip -9 -kf "$f"
done

echo "==> Deploying to $WEBROOT"
sudo mkdir -p "$WEBROOT"
sudo rsync -a --delete "$PROJECT/out/" "$WEBROOT/"
sudo chown -R http:http "$WEBROOT" 2>/dev/null || sudo chown -R nginx:nginx "$WEBROOT" 2>/dev/null || true

echo "==> Deploying the live terminal to dev.${DOMAIN}"
# dev.xibe.ai serves the SAME static export; its nginx root location
# rewrites / to the /dev/ page (the interactive xibe terminal).
DEV_WEBROOT="/var/www/dev.${DOMAIN}"
sudo mkdir -p "$DEV_WEBROOT"
sudo rsync -a --delete "$PROJECT/out/" "$DEV_WEBROOT/"
sudo chown -R http:http "$DEV_WEBROOT" 2>/dev/null || sudo chown -R nginx:nginx "$DEV_WEBROOT" 2>/dev/null || true

echo "==> Syncing nginx vhost (includes stats + analytics subdomains)"
# The stats feed's token (see the top of ${DOMAIN}.nginx): made once, kept on
# the box only.
if ! sudo test -s /etc/nginx/stats-ws-token.map; then
  printf 'default "%s";\n' "$(head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n')" \
    | sudo install -m 600 /dev/stdin /etc/nginx/stats-ws-token.map
fi
# Keep the vhosts that are serving now: a config nginx rejects must not stay
# installed, or the next nginx restart (a reboot, a package update) takes
# every site down with it.
NGX_BACKUP=$(sudo mktemp -d)
for f in "${DOMAIN}" "dev.${DOMAIN}" agentty.org; do
  sudo cp -a "/etc/nginx/sites-available/$f" "$NGX_BACKUP/" 2>/dev/null || true
done
sudo cp "$PROJECT/${DOMAIN}.nginx" "/etc/nginx/sites-available/${DOMAIN}"
sudo ln -sf "/etc/nginx/sites-available/${DOMAIN}" "/etc/nginx/sites-enabled/${DOMAIN}"
sudo cp "$PROJECT/deploy/dev.${DOMAIN}.nginx" "/etc/nginx/sites-available/dev.${DOMAIN}"
sudo ln -sf "/etc/nginx/sites-available/dev.${DOMAIN}" "/etc/nginx/sites-enabled/dev.${DOMAIN}"
# agentty.org (the name before the rename) redirects everything to xibe.ai;
# its file replaces the old site vhost and covers dev.agentty.org too.
sudo cp "$PROJECT/deploy/agentty.org.nginx" /etc/nginx/sites-available/agentty.org
sudo ln -sf /etc/nginx/sites-available/agentty.org /etc/nginx/sites-enabled/agentty.org
sudo rm -f /etc/nginx/sites-enabled/dev.agentty.org
if ! sudo nginx -t; then
  echo "!! nginx rejected the new config; putting the previous vhosts back" >&2
  sudo cp -a "$NGX_BACKUP"/. /etc/nginx/sites-available/
  sudo rm -rf "$NGX_BACKUP"
  exit 1
fi
sudo rm -rf "$NGX_BACKUP"
sudo systemctl reload nginx

echo "==> Notifying IndexNow (Bing/DuckDuckGo/Yandex) of the current sitemap"
# Free, zero-auth push so new/changed pages (e.g. a new blog post) get
# crawled in minutes instead of waiting on the next organic crawl. Google
# doesn't consume IndexNow — it relies on the sitemap.xml <lastmod> plus
# Search Console verification (already in app/layout.tsx). Never fails deploy.
node scripts/submit-indexnow.mjs || echo "   (IndexNow submission skipped)"

echo "==> Syncing the live xibe backend service"
# node deps for the live PTY/mock-model server (node-pty is native; only
# rebuilds when missing).
if [ ! -f "$PROJECT/deploy/live/node_modules/node-pty/build/Release/pty.node" ]; then
  ( cd "$PROJECT/deploy/live" && npm install --no-audit --no-fund && npm rebuild node-pty )
fi
# The unit was agentty-live.service before the rename; it holds the same port.
if systemctl list-unit-files agentty-live.service >/dev/null 2>&1; then
  sudo systemctl disable --now agentty-live.service >/dev/null 2>&1 || true
  sudo rm -f /etc/systemd/system/agentty-live.service
fi
sudo cp "$PROJECT/deploy/xibe-live.service" /etc/systemd/system/xibe-live.service
sudo systemctl daemon-reload
sudo systemctl enable xibe-live.service >/dev/null 2>&1 || true
sudo systemctl restart xibe-live.service

echo "==> Done. https://${DOMAIN} is live."
echo "    Live terminal:      https://dev.${DOMAIN}"
echo "    Server-side stats:  https://stats.${DOMAIN}"
echo "    Product analytics:  https://analytics.${DOMAIN}"

