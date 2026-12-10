# Front end

Next.js App Router in `apps/web`. Decisions and their reasons are in `decisions.md`, section "Front end". This page is the map.

## Folders

```
apps/web/src/
  app/                    one folder per route: / (Home), b/[address] (a page, or Nowhere), search, history, publish
    layout.tsx            fonts, people, PersonProvider, Toolbar
    globals.css           design tokens (Tailwind v4 @theme), the motion classes (m-*)
  components/
    frame/                the browser's own chrome: Toolbar, Omnibox (the one field), Screen, Strip, TrailPanel
    ui/                   Skeleton, Spinner, EmptyState, ErrorState, ConfirmDialog
    home/ search/ history/ publish/   one screen each, with a pure `*-model` beside it
    page-view/
      SandboxedPage       THE containment boundary (iframe, sandbox, policy, link listener, inert until attached)
      AddressScreen       draws an address from a `PageCopy`: fresh from the server, or the kept one
      ReturnGate          on Back or Forward, draws the kept copy in the route's place, with the notice
      page-copy.ts        the `PageCopy` shape, what changed since, and the loader used by server and browser
      PageView            joins SandboxedPage to go(), the link readout and scroll
      Nowhere             the page for an address with nothing at it
  lib/
    api/                  the one typed API client
    trail/
      model.ts            the trail as plain data (pure, unit tested)
      arrival.ts          which visit an arrival is (pure)
      intent.ts           go() and the pending intent
      navigation-adapter.ts  the only file that touches window.navigation / history: two adapters, one interface
      entry-storage.ts    per history entry data and kept page copies in sessionStorage
      fake-browser.ts     a fake tab for the unit tests, with or without the Navigation API
      store.ts            ties the four together at run time
    person/               who is browsing
    toast/                ToastProvider and useToast
    content-stamp.ts      counts this tab's publishes, saves and deletes, so Home and the publish form are asked for again on Back
apps/web/e2e/             Playwright tests
```

Rules: no `fetch` outside `lib/api`. No colour, font or shadow literal outside `globals.css`. Author text (titles, names, link text, hrefs) is printed as React text and nothing else; author HTML goes through `SandboxedPage` and nowhere else.

## Seams

- **A screen.** Every page renders exactly one `Screen`. It draws the strip and the trail panel, names the stop on the trail and records the visit when the stop is an address. `stop.kind` is one of `home`, `page`, `nowhere`, `search`, `history`, `publish`; only `page` and `nowhere` are visits.
- **Opening an address.** `useGo()` gives `go(address, { via, query })`. Pass the address as typed or as found, never normalised; `via` is what gets recorded. A plain `<Link href="/b/...">` would be recorded as `typed`, so addresses always go through `go()`.
- **The trail.** `useTrail()` gives the stops, the current one and how it was reached, and `back()`, `forward()`, `jumpTo(key)`. `ready` is false on the server and during hydration.
- **Who is browsing.** `usePerson()` gives `{ people, person, choose(id) }`.
- **The one field.** `Omnibox` is the only address or search field, in two sizes. Its rows and default row are worked out in `omnibox-model.ts`.
- **Toasts and questions.** `useToast()` shows a toast, optionally with one action such as Undo. `ConfirmDialog` is a native `<dialog>` used before anything is removed.

### Putting a screen back: `useEntryData<T>(name)`

A named value kept with the current history entry in `sessionStorage`.

```tsx
const snapshot = useEntryData<SearchSnapshot>("search-results");
useEffect(() => {
  if (snapshot.key === null) return;          // trail not ready yet
  const saved = snapshot.read();              // undefined on a fresh arrival
  ...
}, [snapshot.key]);
snapshot.write({ ... });                      // whenever there is something to keep
```

`key` changes when the tab moves to another entry, so an effect keyed on it runs once per arrival. For scroll offsets or anything outside React, `getTrailStore().entries` has `read(key)`, `patch(key, { scrollY })`, `getData`, `setData`.

### Scroll of our own screens: `useEntryScroll(entryKey, ready)`

`components/frame/use-entry-scroll.ts`. Put the returned ref on the element that scrolls. `entryKey` is the key of the history entry the screen belongs to (null while the tab is already on another stop), `ready` is true once the rows are on screen. The offset is put back once, then saved while scrolling. Search and History use it.

## Screens

- **Home** (`/`). The server fetches `GET /sites` once. "Pick up where you left off" is fetched in the browser for whoever is browsing (`GET /visits?limit=4`).
- **Search** (`/search?q=`). The page passes the trimmed `q`; `SearchScreen` fetches `GET /search` and `GET /sites` in the browser and keeps both with the history entry (`useEntryData` name `search-results`). A return to the entry draws from what was kept.
- **History** (`/history`). Fetched in the browser, 50 at a time with the API cursor, more when the end of the list comes near (IntersectionObserver). The filter and the chips narrow the rows already loaded. The list is kept with the history entry (name `history`); on a return it is drawn from there, then the newest page is fetched and merged in (`withLatest`). Remove on a row holds its `DELETE /visits/:id` back until the toast with Undo ends (sent at once on leaving); Clear history is the one clear button: a first dialog offers the last hour, the last 24 hours, the last 7 days or all history, a second names the exact range and asks again, and only then `DELETE /visits?personId=` is sent, with `since` for a time range.
- **Publish** (`/publish`, `?address=` prefills). The preview is `SandboxedPage`, the same component as the page view. API errors are mapped to fields in `publish-model.ts`.
- **Edit** (`/publish?edit=<address>`). Fetches `GET /sites/:address` in the browser and renders the publish form with address and author locked; "Save changes" sends `PUT /sites/:address` as whoever is browsing.
- **A page** (`/b/<address>`). The route builds a `PageCopy` on the server and hands it to `AddressScreen`, which keeps it with the stop. A return by Back or Forward is drawn from the kept copy by `ReturnGate`; see "What comes back on return" in `decisions.md`. Edit page and Delete page are offered to the author. Delete sends `DELETE /sites/:address`, then draws Nowhere in place.
- **Nowhere**. Fetches `GET /search?q=<first label>` for "Pages that mention ...".

## Loading, empty and error states

Every region that waits for data ends in content, an empty state or an error, built from the pieces in `components/ui`. A skeleton stays invisible for 150 ms, so a fast answer never flashes one. Each route has a `loading.tsx`. Because `/b/[address]` now streams, its redirect to the normalised address reaches the browser as a client side replace (status 200), not as an HTTP 307.

## Tests

- Unit and component tests: Vitest with jsdom, next to the code. `pnpm test:web`. `store.test.ts` has a fake tab that behaves like a browser's history.
- End to end: Playwright in `apps/web/e2e/`, one Chromium, one worker. `pnpm test:e2e`.
  - The config starts its own API on port 3101 against the database `smallweb_e2e` and its own web dev server on port 3100. It never uses the development ports or the `smallweb` database. MongoDB must be running (`pnpm db`).
  - `global-setup.ts` drops and seeds `smallweb_e2e`; `global-teardown.ts` drops it. `database.ts` refuses any other database name.
  - An author's page runs no script, so the tests read its frame from our document and click in it with the real mouse. Walks are found in the link graph of the seeded pages, not written down.
  - Specs: `trail` (the recorded walk, restore on return, the same address typed again, refresh and deep link), `search`, `omnibox` (the list while typing, Enter on a page, an address and the search row, the list over an open page, the Home button, one text field in the toolbar), `nowhere`, `history`, `publish`, `containment`.
  - `screenshots.spec.ts` is skipped unless `SHOTS_DIR=<folder>` is set; then it writes each screen as a PNG file.
  - If the browser is missing: `pnpm --filter web exec playwright install chromium`.
