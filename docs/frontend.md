# Front end

Next.js App Router in `apps/web`. Decisions and their reasons are in `decisions.md`, section "Front end". This page is the map.

## Folders

```
apps/web/src/
  app/
    layout.tsx            fonts, people, PersonProvider, Toolbar
    globals.css           design tokens (Tailwind v4 @theme), base styles
    page.tsx              Home (placeholder)
    b/[address]/page.tsx  a page, or Nowhere
    search/page.tsx       Search (placeholder)
    history/page.tsx      History (placeholder)
    publish/page.tsx      Publish (placeholder)
    error.tsx             "out of reach", when the API does not answer
  components/
    frame/                the browser's own chrome
      Toolbar, AddressBar, SearchField, PersonPicker
      Screen              strip + content area + trail panel, for one stop
      Strip, TrailPanel, arrival-words, trail-panel-state
      Icon, styles        the icon set and the shared class lists
      Placeholder         stands in for the screens part 2 builds
    page-view/
      SandboxedPage       THE containment boundary (iframe, sandbox, policy, link listener)
      PageView            joins SandboxedPage to go(), the link readout and scroll
      LinkReadout         "This link goes to ..."
      Nowhere             the page for an address with nothing at it
      NowhereMentions     slot for part 2: "Pages that mention ..."
      AboutThisPage       trail panel section for a page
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
    local-storage.ts      useStoredValue
    format.ts             formatDate
```

Rules: no `fetch` outside `lib/api`. No colour, font or shadow literal outside `globals.css`. Shared controls come from `components/frame`. Author text (titles, names, link text, hrefs) is printed as React text and nothing else; author HTML goes through `SandboxedPage` and nowhere else.

## Seams for part 2

### A screen: `Screen`

Every page renders exactly one `Screen` (`components/frame/Screen.tsx`). It draws the strip and the trail panel, names the stop on the trail and records the visit when the stop is an address.

```tsx
<Screen
  stop={{ kind: "search", query, title: "Search" }}   // StopInfo: kind, address?, query?, title, author?
  facts={["set by the browser", "every word of every page, titles included"]}
  name="..."      // optional: strip title when it is not stop.title
  panel={...}     // optional: extra sections under the trail in the trail panel
>
  ...the page...
</Screen>
```

`stop.kind` is one of `home`, `page`, `nowhere`, `search`, `history`, `publish`. It decides the strip label (`page` is "Author's page, sandboxed", the rest "Not an author's page"), the trail row, and whether a visit is recorded (`page` and `nowhere` only). The four placeholder pages already pass the right `stop` and `facts`: replace the `<Placeholder>` inside and keep the `Screen`.

For a `search` stop, `stop.query` must be the `q` of the URL (trimmed): the screen is matched to the URL by it.

### Opening an address: `go()`

```tsx
const go = useGo();
go("tidepool.zz", { via: "search", query: "tide" });   // a search result
go(item.address, { via: "history" });                   // a history row
go(typed, { via: "typed" });                            // anything typed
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

### Nowhere's right hand side: `NowhereMentions`

`components/page-view/NowhereMentions.tsx` receives `word` and the `results` that `GET /search` found for it (already fetched by the page). Part 1 draws the heading and count; the marked block is where the result cards, "See all results" and the closing note go.

### Other things to know

- The publish page receives `?address=` from Nowhere.
- `TrailPanel` shows "search results" under a search stop. To show "4 pages found" as in the design, add a field to `StopInfo` and pass it from the search page.
- The toolbar's search field shows the `q` of the URL on `/search`.
- `VIA_ICON` and `VIA_WORD` in `components/frame/arrival-words.tsx` are the glyph and word for each `via`; History should use them.
- Tests are Vitest with jsdom, next to the code (`*.test.ts(x)`). `store.test.ts` has a fake tab that behaves like a browser's history; reuse it for new trail behaviour.
