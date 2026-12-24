# xibe.ai

The homepage and documentation site for [**xibe**](https://github.com/xibe-ai/xibe) — blazing-fast Claude in your terminal.

Built with **Next.js 15** (App Router) as a fully static export, deployed behind nginx with a Let's Encrypt SSL cert. Live at **[xibe.ai](https://xibe.ai)**.

## Develop

```bash
npm install
npm run dev        # http://localhost:3000
```

## Build

```bash
npm run build      # static export → out/
```

## Deploy

`./deploy.sh` does all of it: syncs the docs and content from the xibe repo,
builds the static export, rsyncs `out/` to the nginx webroots
(`/var/www/xibe.ai`, `/var/www/dev.xibe.ai`), installs the vhosts and the live
demo's unit, and reloads nginx. On the box it runs by itself on every push
and release (`deploy/README.md`).

nginx serves it over HTTPS (TLS 1.2/1.3, HSTS, gzip, immutable cache on
`/_next/static/`); the cert is issued and renewed via certbot + Let's Encrypt.
The vhost lives at `/etc/nginx/sites-available/xibe.ai`.

## Structure

| Path | Contents |
|------|----------|
| `app/page.tsx` | Landing page (hero, speed, features, compare, tools, CTA) |
| `app/docs/` | Documentation + user manual (18 pages) |
| `app/{contributing,security,community,…}` | OSS essentials |
| `components/` | Nav, footer, sidebar, doc helpers, animated logo + TUI replica |
| `components/HeroBackground.tsx` | Digital-rain hero backdrop |
| `lib/site.ts` | Site config + navigation tree |
| `deploy.sh` | Build + deploy + cert helper |
