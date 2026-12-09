# The Small Web

Next.js browser UI (`apps/web`), NestJS API (`apps/api`), MongoDB.

```sh
pnpm install
pnpm db        # MongoDB in Docker on :27017
pnpm seed      # sample sites, people and history (safe to re-run)
pnpm dev:api   # http://localhost:3001
pnpm dev:web   # http://localhost:3000
pnpm test      # API tests (needs MongoDB, uses smallweb_test databases), then web tests
pnpm test:web  # web unit tests only (no database)
pnpm typecheck:web
pnpm lint
```
