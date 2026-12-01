# AGENTS.md

Static frontend for visualizing GTFS Realtime feeds, deployed to
`viz.rt.gtfs.zone` from `v*` tags.

## Commands

```bash
pnpm vuln         # osv-scanner vulnerability gate
pnpm e2e          # screenshot specs (Playwright, web-common preset)
```

## Architecture

### Shared modules (`gtfs-zone-web-common`)

About a third of the app (the scheduled feed parser, the realtime types and live
index, the page furniture and the app shell) lives in the `gtfs-zone-web-common`
package, a git dependency shipping raw TypeScript. Import it as
`gtfs-zone-web-common/{ui,gtfs,map,util}/...`; `tsconfig.json` `paths` and a
`resolve.alias` in `vite.config.js` point at `node_modules/gtfs-zone-web-common/src`.
`src/shell.ts` mounts the shell and `index.ts` must import it first.

A shared change is a commit in gtfs-zone-web-common, a tag, and a bump in each
consumer. It is not edited here. The dev server restarts itself when
`pnpm-lock.yaml` changes (`restartOnLockfile` in `vite.config.js`): Vite does
not watch `node_modules`, so a stale transform can load two copies of a shared
module (logged as `loaded twice`).

`pnpm common:local` links `../gtfs-zone-web-common` in place of the pinned tag,
so its edits show up live; `pnpm common:tag` restores the tag. Build and push
fail while the link is local. `resolve.dedupe` resolves web-common's peers from
this app, so each one it imports must be a direct dependency here.

## Conventions

- **Commits**: Conventional Commits, enforced by the `commit-msg` hook. Setup and
  release are in [CONTRIBUTING.md](CONTRIBUTING.md).
- **Verification**: stop at `pnpm typecheck` / `pnpm build` and hand off; the
  user checks in the browser.
- **Screenshots**: `e2e/screenshots.spec.ts` loads web-common's MBTA demo feed
  with realtime payloads built from it (`e2e/rt-feed.ts`), served from a
  fixture host. `screenshots.yml` runs it on pull requests and main (Argos) and
  on `v*` tags (also to data.gtfs.zone/screenshots/viz-rt/).
- **UI**: conventions live in gtfs-zone-web-common's `AGENTS.md`.
- **Plans**: write plans to `CURRENT_PLAN.md` at the repo root as a
  checklist (`- [ ]`), ticked off as work lands. It is neither tracked nor
  gitignored: never stage or commit it.
