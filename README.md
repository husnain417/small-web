# The Small Web

Next.js browser UI (`apps/web`), NestJS API (`apps/api`), MongoDB.

Narrated walkthrough: https://www.loom.com/share/f329ea916e394956baefe82b6a47e3cb

```sh
pnpm install
pnpm db          # MongoDB in Docker on :27017
pnpm seed        # sample sites, people and history; only adds, safe to re-run
pnpm seed:reset  # empties the database, then seeds: use this before a demo
pnpm dev:api     # http://localhost:3001
pnpm dev:web     # http://localhost:3000
pnpm test        # API tests (needs MongoDB, uses smallweb_test databases), then web tests
pnpm test:web    # web unit tests only (no database)
pnpm test:e2e    # browser tests: own API (:3101), own web server (:3100), own database (smallweb_e2e)
pnpm typecheck:web
pnpm lint
```
