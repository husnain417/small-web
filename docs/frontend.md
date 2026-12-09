# Front end

Next.js App Router in `apps/web`. Decisions and their reasons are in `decisions.md`, section "Front end". This page is the map.

## Folders

```
apps/web/src/
  app/
    layout.tsx            fonts, people, PersonProvider, Toolbar
    globals.css           design tokens (Tailwind v4 @theme), the motion classes (m-*), base styles
    page.tsx              Home
    b/[address]/page.tsx  a page, or Nowhere
    search/page.tsx       Search
    history/page.tsx      History
    publish/page.tsx      Publish
    error.tsx             "out of reach", when the API does not answer
  components/
    frame/                the browser's own chrome
      Toolbar, PersonPicker
      Omnibox             the one field, a combobox with its suggestion list; two sizes (toolbar, home)
      omnibox-model       address or words, the rows and the default row, the field at rest, splitMatch (pure)
      Screen              strip + content area + trail panel, for one stop
      Strip, TrailPanel, arrival-words, trail-panel-state
      Icon, styles        the icon set and the shared class lists
      use-entry-scroll    keeps a screen's scroll offset with its history entry
    ui/                   Skeleton, Spinner, EmptyState: the loading, empty and error pieces
                          ConfirmDialog: the question before something is removed (native <dialog>)
    common/
      Snippet             a search snippet from the API's segments, matches in <mark>; tidySnippet
    home/
      Home                the wordmark, the Omnibox in its home size, the two shortcuts, the three lists
      home-model          the sentence under the wordmark, who writes here (pure)
    search/
      SearchScreen        results, "Pages without this word", the snapshot for a return
      match-place         "In the title and the text" or "In the text" (pure)
    history/
      HistoryScreen       the list, paging, the filter, the chips, jump to a day, remove with Undo, clear day, clear all
      history-model       filtering, grouping by day, arrival wording, bringing a kept list up to date, putting a row back (pure)
    publish/
      PublishForm         the form and the live preview; with `editing` it changes a page that exists
      EditPage            /publish?edit=: fetches the page, checks who is browsing, then the form
      publish-model       the address note, when Publish is offered, API errors by field (pure)
    page-view/
      SandboxedPage       THE containment boundary (iframe, sandbox, policy, link listener)
      PageView            joins SandboxedPage to go(), the link readout and scroll
      LinkReadout         "This link goes to ..."
      Nowhere             the page for an address with nothing at it
      NowhereMentions     "Pages that mention ...", on the right of Nowhere when a page does
      AboutThisPage       trail panel section for a page
      PageActions         Edit page and Delete page, for the author only (strip and panel)
  lib/
    api/                  the one typed API client: client.ts, types.ts
    trail/
      model.ts            the trail as plain data (pure, unit tested)
      arrival.ts          which visit an arrival is (pure)
      intent.ts           go() and the pending intent
      navigation-adapter.ts  the only file that touches window.navigation / history
      entry-storage.ts    per history entry data in sessionStorage
      store.ts            ties the four together at run time
      hooks.ts            useTrail, useGo, useStopArrival, useEntryData
    person/               who is browsing: PersonProvider, usePerson
    toast/                ToastProvider and useToast
    content-stamp.ts      counts this tab's publishes, saves and deletes, so Back never shows a stale copy
    local-storage.ts      useStoredValue
    format.ts             dates, times, day names, counts
  e2e/                    Playwright tests (see "Tests")
  playwright.config.ts
```

Rules: no `fetch` outside `lib/api`. No colour, font or shadow literal outside `globals.css`. Shared controls come from `components/frame`. Author text (titles, names, link text, hrefs) is printed as React text and nothing else; author HTML goes through `SandboxedPage` and nowhere else.

## Seams

### A screen: `Screen`

Every page renders exactly one `Screen` (`components/frame/Screen.tsx`). It draws the strip and the trail panel (on every screen; `TrailPanelPlace` slides it in and out), names the stop on the trail and records the visit when the stop is an address.

```tsx
<Screen
  stop={{ kind: "search", query, title: "Search" }}   // StopInfo: kind, address?, query?, title, author?
  facts={["set by the browser", "every word of every page, titles included"]}
  name="..."      // optional: strip title when it is not stop.title
  panel={...}     // optional: extra sections under the trail in the trail panel
  actions={...}   // optional: small buttons at the right end of the strip (PageActions)
>
  ...the page...
</Screen>
```

`stop.kind` is one of `home`, `page`, `nowhere`, `search`, `history`, `publish`. It decides the strip label (`page` is "Author's page, sandboxed", the rest "Not an author's page"), the trail row, and whether a visit is recorded (`page` and `nowhere` only). Every page passes its own `stop` and `facts`.

For a `search` stop, `stop.query` must be the `q` of the URL (trimmed): the screen is matched to the URL by it.

### Opening an address: `go()`

```tsx
const go = useGo();
go("tidepool.zz", { via: "search", query: "tide" });   // a search result
go(item.address, { via: "history" });                   // a history row
go(typed, { via: "typed" });                            // anything typed, and a row picked in the field's list
```

Pass the address as typed or as found; never normalise it. `via` is what gets recorded. Do not use `<Link href="/b/...">` for an address: it would be recorded as `typed`. For the browser's own pages use `<Link>` or `router.push` (`searchPath(query)` builds `/search?q=`).

### The trail: `useTrail()`

`{ ready, supported, trail: { stops, index, dropped }, current, backStop, forwardStop, canGoBack, canGoForward, position, arrival, back(), forward(), jumpTo(key) }`. `ready` is false on the server and during hydration: render something sensible without the trail first. `current` is the stop the tab is on, including how it was reached (`via`, `from`, `viaQuery`, `linkText`).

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

### Who is browsing: `usePerson()`

`{ people, person, choose(id) }`. `person` is null only when the API gave no people. History should refetch when `person.id` changes.

### Scroll of our own screens: `useEntryScroll(entryKey, ready)`

`components/frame/use-entry-scroll.ts`. Put the returned ref on the element that scrolls. `entryKey` is the key of the history entry the screen belongs to (null while the tab is already on another stop), `ready` is true once the rows are on screen. The offset is put back once, then saved while scrolling. Search and History use it.

### The one field: `Omnibox`

`components/frame/Omnibox.tsx`. The toolbar and Home render the same component; there is no other address or search field.

```tsx
<Omnibox size="toolbar" rest={restValue(pathname, q)} className="min-w-0 flex-1" />   // Toolbar
<Omnibox size="home" sites={sites} onOpenChange={setListOpen} className="..." />      // Home
```

- `size` changes measures and type sizes only (the `SIZES` table). Behaviour is the same in both.
- `rest` is what the field shows when nobody is typing: `restValue()` gives the address on a page or Nowhere (with the small ADDRESS label), the words on Search, nothing on Home, History and Publish.
- `sites` is optional: a screen that already has the list of sites passes it, so "a page lives there" is known before the server answers. The toolbar has no list and learns it from the answer.
- It navigates by itself, with `useGo()` and the router. It asks `suggestSites(text, 6, signal)` (`GET /suggest`) 120 ms after the last keystroke (`SUGGEST_DELAY_MS`); nothing else in the app calls that endpoint.
- The rows and the default row are worked out in `omnibox-model.ts` (`buildRows`). The rules are in `decisions.md`, "The one field".

### Toasts: `useToast()`

```tsx
const toast = useToast();
toast.show("Published rye-starter.zz");            // something changed (5 s)
toast.error("Not published: a page already lives here");   // something failed (8 s, role="alert")
toast.info("...");                                 // neither
toast.errorOnce("visit-not-recorded", "...");      // shown once until clearOnce(key)

const id = toast.show("Removed from history", {
  action: { label: "Undo", onAction: putTheRowBack },
  onClose: (end) => { if (end !== "action") sendTheDelete(); },   // "action" | "expired" | "dismissed"
});
toast.dismiss(id);                                 // close it early; onClose gets "dismissed"
```

One `ToastProvider` in the root layout draws them at the bottom right, three at most. Without a provider (a component test) the calls do nothing and return 0.

### Asking first: `ConfirmDialog`

```tsx
<ConfirmDialog open={asking} title={<>Delete {address}?</>} confirmLabel="Delete page" busyLabel="Deleting"
  busy={busy} onConfirm={remove} onCancel={() => setAsking(false)}>
  The page will be gone for everyone. ...
</ConfirmDialog>
```

`components/ui/ConfirmDialog.tsx`. Render it always and switch `open`: it calls `showModal()` and `close()` on a native `<dialog>`, so focus is trapped and returned by the browser and Escape cancels. While `busy`, Escape and both buttons do nothing. Used by Delete page and by Clear history, which opens it twice: once to choose how far back to delete, once to confirm.

### Motion

Use the classes in `globals.css`, not durations of your own: `m-colors` (hover and state changes), `m-press`, `m-underline` (a title that underlines on hover, also under a `.group`), `m-rise` with `style={stagger(n)}` from `frame/styles` for rows that arrive one after another, `m-fade`, `m-drop`. All of them are still under `prefers-reduced-motion: reduce`. JS that animates (the history row closing up) must check the same media query.

## Screens

- **Home** (`/`). The server fetches `GET /sites` once. The field is the `Omnibox` in its home size; while its list is open the three lists under it are hidden. "Pick up where you left off" is fetched in the browser for whoever is browsing (`GET /visits?limit=4`) and again when the person changes.
- **Search** (`/search?q=`). The page passes the trimmed `q`; `SearchScreen` fetches `GET /search` and `GET /sites` in the browser and keeps both with the history entry (`useEntryData` name `search-results`). A return to the entry draws from what was kept.
- **History** (`/history`). Fetched in the browser, 50 at a time with the API cursor, more when the end of the list comes near (IntersectionObserver). The filter and the chips narrow the rows already loaded. The list is kept with the history entry (name `history`); on a return it is drawn from there, then the newest page is fetched and merged in (`withLatest`). Remove on a row holds its `DELETE /visits/:id` back until the toast with Undo ends (sent at once on leaving); Clear history is the one clear button: a first dialog offers the last hour, the last 24 hours, the last 7 days or all history, a second names the exact range and asks again, and only then `DELETE /visits?personId=` is sent, with `since` for a time range.
- **Publish** (`/publish`, `?address=` prefills). The preview is `SandboxedPage`, the same component as the page view. API errors are mapped to fields in `publish-model.ts`.
- **Edit** (`/publish?edit=<address>`). `EditPage` fetches `GET /sites/:address` in the browser (loading, failed, gone, not the author) and renders `PublishForm` with `editing`: address and author locked, "Save changes" sends `PUT /sites/:address` as whoever is browsing, then `go()` to the page.
- **A page** (`/b/<address>`). `PageActions` offers Edit page and Delete page to the author. Delete sends `DELETE /sites/:address`, then `router.refresh()` draws Nowhere in place.
- **Nowhere**. The page fetches `GET /search?q=<first label>` and, when there are results, `GET /sites` for the author names. With no results `Nowhere` gets `mentions={null}` and draws one column.

## Loading, empty and error states

Every region that waits for data ends in content, an empty state or an error. The pieces are in `components/ui` and are the only ones to use:

- `Skeleton`, `SkeletonLines` and the `Loading` wrapper (`Skeleton.tsx`). `Loading` sets `aria-busy`, carries a "Loading" label for screen readers and stays invisible for 150 ms (`animate-appear`), so a fast answer never flashes a skeleton. The shimmer is behind `motion-safe`. Shape the bars like what replaces them.
- `Spinner` for a button, a field or a "loading more" row.
- `EmptyState` (title, one line of help, optional action; `size="line"` in a column or panel) and `ErrorState` (the same with "Try again", `role="alert"`). A screen keeps an `attempt` counter in its fetch effect's dependencies for the retry.

Route level: each route has a `loading.tsx` that draws `RouteLoading` (`components/frame`): the strip in a neutral state, the route's skeleton (`HomeLoading`, `SearchLoading`, `HistoryLoading`, `PublishLoading`, `PageSkeleton`) and the trail panel's place. Because `/b/[address]` now streams, its redirect to the normalised address reaches the browser as a client side replace (status 200), not as an HTTP 307.

`NavigationProgress` (in the toolbar) draws a thin line while a navigation is pending. `lib/navigation-progress.ts` holds the state: it starts on a click on a link of ours, in `go()` and in the field's own pushes, ends when the tab reaches another entry or path, and gives up after 8 s.

People arrive with the root layout from the server, so the person picker and the Publish author list have no loading state: with no people they are disabled and say "nobody".

## Tests

- Unit and component tests: Vitest with jsdom, next to the code (`*.test.ts(x)`). `pnpm --filter web test`. `store.test.ts` has a fake tab that behaves like a browser's history; reuse it for new trail behaviour.
- End to end: Playwright in `apps/web/e2e/`, one Chromium, one worker. `pnpm --filter web test:e2e` (or `pnpm test:e2e` at the root).
  - The config starts its own API on port 3101 against the database `smallweb_e2e` and its own web dev server on port 3100 pointed at that API. It never uses the development ports or the `smallweb` database. MongoDB must be running (`pnpm db`), and ports 3100 and 3101 must be free.
  - `global-setup.ts` drops and seeds `smallweb_e2e`; `global-teardown.ts` drops it. `database.ts` refuses any other database name.
  - `helpers.ts`: an author's page runs no script, so the tests read its frame from our document (same origin) and click in it with the real mouse. Walks are found in the link graph of the seeded pages, not written down.
  - `helpers.ts` also has the field: `toolbarField`, `homeField`, `suggestionList`, `typeAddress` (Enter on the address row) and `searchFor` (a click on the search row, because Enter opens the first page once the list has it).
  - Specs: `trail` (the recorded walk, restore on return, the same address typed again, refresh and deep link), `search`, `omnibox` (the list while typing, Enter on a page, an address and the search row, the list over an open page, the Home button, one text field in the toolbar), `nowhere`, `history`, `publish`, `containment`.
  - `screenshots.spec.ts` is skipped unless `SHOTS_DIR=<folder>` is set; then it writes the seven screens of the design as PNG files, plus Nowhere with no mentions (`B-Nowhere-empty`), the field in use in both sizes (`Omnibox-toolbar-typing`, `Omnibox-home-typing`) and a toast.
  - Playwright is pinned to the version whose Chromium build is the one installed. If the browser is missing: `pnpm --filter web exec playwright install chromium`.

### Other things to know

- The publish page receives `?address=` from Nowhere.
- `TrailPanel` shows what a search stop found ("5 pages found"). `SearchScreen` calls `getTrailStore().noteResultCount(entryKey, count)` when its results arrive; the count is kept on the stop record (`resultCount`). Until then the line reads "search results".
- The toolbar, left to right: Back, Forward, Home (a house, a link to `/`), the field, History, Publish, Trail, who is browsing.
- `VIA_ICON` and `VIA_WORD` in `components/frame/arrival-words.tsx` are the glyph and word for each `via`. History has its own word list (`ARRIVED_WORD`), because a recorded return does not say whether it was Back or Forward.
