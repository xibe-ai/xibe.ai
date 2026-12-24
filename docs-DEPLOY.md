# Docs pipeline & auto-deploy

The `/docs` section of xibe.ai is **rendered from Markdown that lives in the
xibe repo** — not from page components in this repo. You edit docs next to the
code; a push rebuilds and redeploys the site automatically.

## Where things live

| Piece | Location |
|-------|----------|
| **Docs source of truth** | `xibe-ai/xibe` → `docs/website/*.md` (one file per page) |
| Format spec for authors | `xibe-ai/xibe` → `docs/website/README.md` |
| Synced copy (committed fallback) | this repo → `content/docs/*.md` |
| Loader (frontmatter → nav + HTML) | `lib/docs.ts`, `lib/docs-tokens.ts` |
| Markdown renderer (kbd, callouts, tokens, directives) | `lib/markdown.ts` |
| Generated sidebar order | `lib/docs-nav.generated.ts` |
| The one route that renders every doc | `app/docs/[[...slug]]/page.tsx` |
| Sync script | `scripts/sync-docs.mjs` (run by `deploy.sh`) |

## The flow

```
edit docs/website/*.md in the xibe repo
        │  push to master
        ▼
GitHub webhook  →  https://xibe.ai/_deploy-hook   (webhook.mjs on the web box)
        │  autodeploy.sh  →  ./deploy.sh
        │     ├─ scripts/sync-docs.mjs   (fetch docs/website from GitHub@master)
        │     ├─ measure-stats / fetch-release / fetch-repo
        │     ├─ next build  →  out/
        │     └─ rsync out/ → /var/www/xibe.ai  + reload nginx
        ▼
https://xibe.ai/docs   (live)
```

Pushing to **this** repo's `master` also triggers the deploy (site-code changes),
and a timer on the box redeploys every 30 minutes as a backstop. No GitHub
Actions workflow is involved; the listener, the timer and their setup are
described in `deploy/README.md`.

## Editing docs (the common case)

1. Edit or add a `.md` file under `docs/website/` in the **xibe** repo.
2. Frontmatter drives everything — see `docs/website/README.md`. To add a page,
   add a file with `title`, `description`, `nav_section`, `nav_order`, `slug`.
3. Push. The site redeploys in ~1 min. No change needed in this repo.

Preview locally from a sibling checkout (`../agentty`): `npm run dev` — the
loader reads `../agentty/docs/website` automatically. Or run
`node scripts/sync-docs.mjs` then `npm run build`.
