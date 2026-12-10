# Decisions

What the browser and its API do, and why. Each line is a decision or something knowingly left out. The fields and indexes are in `data-model.md`, the endpoints in `api.md`, the map of the web app in `frontend.md`.

## Domain

- A site is one page of HTML at a unique address, with a title and an author. The HTML is embedded in the site document because there is only ever one page.
- A person is a unique name. No sign in, no passwords. "Author" is derived (a person who has sites), not a stored flag, so it cannot drift from the truth.
- A visit stores the address string, not a site id, so a visit to an address that never existed can be recorded.
- History is a log of arrivals, not a list of unique pages. Back and forward arrivals are visits too, with `via: back_forward`.
- Search is one MongoDB `$text` index over `title` (weight 5) and `text` (weight 1). `text` is plain text taken from the HTML when it is stored. No separate search engine.

## Addresses

- Shape: lowercase labels of `a-z`, `0-9` and hyphen, joined by single dots. At least two labels, each 1 to 63 characters, not starting or ending with a hyphen. 253 characters at most. No scheme, port, path, query or fragment: one address is one page.
- `normalizeAddress` trims, lowercases, drops a leading scheme and trailing slashes, and repeats until nothing changes, so normalising twice gives the same as once. Everything that reads or writes an address calls it first. `isValidAddress` checks the normalised form; a path or query is rejected, not cut off.
- Two schemes in a row (`http://http://tidepool.zz`) are left as typed: the API does not guess which part was meant. Publishing it is refused, a visit to it is recorded as typed.
- Normalising runs in time proportional to the input, and anything over 2048 characters as sent is refused before it (`GET /sites/:address` looks only at the first 2048), so one request cannot stall the server. Length is otherwise measured after normalising.
- Left out: non ASCII names, and any check that the last label is a real top level domain. Invented ones such as `.zz` are the point.

## Containing an author's HTML: the server's half

The page is contained twice. The sandboxed frame in the web app (see "Containing an author's HTML" under "Front end") is the boundary; the sanitiser here is a second layer behind it.

- Pages are sanitised with the `sanitize-html` package when published and on every update. The stored `html` is already clean.
- Kept: ordinary content tags (headings, paragraphs, lists, tables, `div`, `span`, `details`, `summary` and the like), `<style>` blocks, the `style`, `class`, `id`, `title`, `lang` and `dir` attributes, `a href`, and `colspan` and `rowspan`. Links are kept as written (`href="tidepool.zz"`); the web app decides how to follow them.
- Removed: `script`, `iframe`, `object`, `embed`, `form` and all form controls, `base`, `meta`, `link`, every `on*` attribute, `img`, `picture`, `source`, `video`, `audio`, `track`, and anything else not on the allow list. URLs may use `http`, `https`, `mailto` or no scheme; `javascript:`, `data:` and protocol relative URLs go. There are no assets to host, and a remote image tells its server who is reading.
- What authors lose: scripts, forms, images, audio and video, embedded frames, external stylesheets, `html`, `head` and `body` tags (style the page with a `body { }` rule in a `<style>` block instead), `svg` and `target` on links.
- Left out: CSS is not parsed or filtered. A style rule can still load a remote image or font through `url()` or `@import`, and `position: fixed` can cover the whole frame. The frame's sandbox and its content security policy contain both: the overlay stays inside the page's own frame and the policy blocks the network loads.
- A removed `img`, media or embed tag with text touching it on both sides leaves a space, so `avocet<img>stilt` is stored and searched as `avocet stilt`, the two words a reader saw.
- A page with no visible text after sanitising (only a `<style>` block) is allowed: it is empty, not unsafe. HTML with nothing at all left (only a `<script>`) is refused with `empty_page`.
- Search text: `htmlToText` drops `script` and `style` content, strips tags, decodes entities and collapses whitespace. Inline tags do not separate words, so a drop cap inside a word leaves it searchable and `<b>red</b><i>shank</i>` is `redshank`, as a browser shows it. Every other tag separates words. It uses the same parser as the sanitiser.

## Seed

- Content: 5 people, 10 sites that link to each other and to a few dead addresses, and 202 visits. Four people have the latest hour only (8 to 16 visits). One, mara, also has 150 visits on 10 days of the three weeks before, 160 in all on 11 days, so History scrolls, pages and has days to jump between.
- The long history is generated, not typed: a walk with a fixed seed over the seeded sites, one sitting a day, that follows links really on the page, keeps its own back and forward list, searches for words that are in the page found, and now and then hits a dead link and comes back.
- Deterministic: every `_id` is fixed and every time is an offset from one constant. No clock, and no random numbers beyond that fixed walk.
- `pnpm seed` is additive and idempotent: people are upserted by `name`, sites by `address`, visits by `_id`. Running it twice changes nothing, and what was added through the app survives. It owns the seed addresses: a seeded site's fields are set back to the seed values, so a page somebody published at a seed address is overwritten. A person whose name is a seed name keeps their id.
- `pnpm seed:reset` deletes every person, site and visit in the database and then seeds, so the data is exactly the seed. Indexes stay. It refuses to run with `NODE_ENV=production`. Use it before a demo: the additive seed cannot remove a test page left on an address the seeded pages link to as dead.
- Seed content goes through the same `normalizeAddress`, `sanitizeSiteHtml` and `htmlToText` as publishing. Both commands build the API and run `dist/seed/seed.js`; the decorators need a real compile and `nest build` is already there.
- The connection sets `waitForModelInit`, so the app and the seed start only after every index is built. A failed index build fails startup.

## API

- Validation happens at the edge with Zod schemas through Nest's `StandardSchemaValidationPipe`. Unknown body fields are ignored, so a client cannot set `publishedAt` or `at`. Unknown query parameters are refused on every endpoint through one strict schema: `/search?Q=tide` is an error, not a silent empty result.
- One error shape for everything, including Nest's own errors (unknown route, unreadable JSON, body too large). `code` is the stable part.
- Only `application/json` bodies are accepted on `POST` and `PUT`. A plain HTML form on any web page can post without a CORS preflight, so reading one would let any site write here. CORS allows only `WEB_ORIGIN`.
- A malformed address on `GET /sites/:address` is a 404 `no_such_address`, the same as an unknown one: to a browser it just leads nowhere, and the body carries the normalised address so the page can say what was looked for. On `POST /sites` it is a 400 `invalid_address`: the author needs to be told.
- An id that is well formed but belongs to nobody is a 400 `no_such_person` everywhere, so clients handle one case.
- Titles: tabs and line breaks become spaces, other control characters go, then it is trimmed and needs 1 to 200 characters, one of them visible. Zero width characters, lone combining marks and the characters that render blank do not count as visible. Bidi overrides and markup in a title are kept as plain text; the web app prints titles as text.
- The 200 KB limit on HTML counts UTF-8 bytes before sanitising. The JSON body limit is 1 MB because escaping makes a 200 KB page longer on the wire.
- A taken address is detected by the unique index, not by looking first, so of several simultaneous publishes exactly one wins.
- `GET /sites` returns every site without paging, and `siteCount` on `GET /people` is a `$lookup` on the unindexed `sites.authorId`. Both are fine for a small web and are the first things to change when it grows.

## Search and suggestions

- `/search` is computed by MongoDB with `$text`, sorted by `textScore`, then by address so equal scores keep one order. 20 results, no paging. Any word may match; more matching words score higher.
- The user can type words, nothing else. The query is cut down to its words before it reaches MongoDB. Left out on purpose: exact phrases and excluding a word. They would need explaining, the snippet could not show why a phrase matched, and a stray quote or hyphen would silently change the results.
- The snippet is built from the stored plain `text`, never from HTML, as `{ text, match }` segments, so the web app highlights without injecting HTML.
- The index stems words and cannot be asked which words matched, so the snippet guesses: it marks a page word with the same rough stem or the same start and a short different ending, and skips the index's own English stop words. It can mark a word the index did not match (`season` for `sea`) or miss an irregular form (`ran` for `running`). Ranking is not affected.
- `/suggest` exists because the text index matches whole stemmed words: `ti` finds nothing there. Suggestions match the typed characters as a substring of the title, address or text, ranked in six tiers by where they matched (see `api.md`).
- It is a scan: a case insensitive `$regex` against every site on every keystroke. Fine for a few hundred small pages; past a few thousand it needs a prefix or n-gram index or a search engine.
- The typed text is never a pattern. `escapeRegex` escapes every character with a meaning in a regular expression, so the user cannot add wildcards or anchors and a literal has nothing to backtrack. `q` must be one string, so no query operator can be sent either.
- Title and address matches are read first (50 at most) and text only matches after, only as many as needed: a two letter query matches the text of most pages, and one capped read would push the title matches out. With more than 50 title or address matches a better one beyond them can be missed; `total` is a separate count and always true.

## Editing and deleting

- `PUT /sites/:address` and `DELETE /sites/:address` are for the page's author; anyone else gets a 403 `not_author`. There is no sign in, so "the author" is whoever is browsing as that person. The check stops mistakes; it is not security.
- An update goes through the same validation, sanitising and text extraction as publishing (one code path). The address cannot change, `publishedAt` stays, `updatedAt` is set. No revisions: an update replaces the page.
- Deleting a page keeps everyone's history of it, because history records what happened. Those items report `exists: false`. The address is free again, for anyone.
- History can be deleted per entry, from an instant on (`since`), per UTC day, or entirely, always for one person: `personId` is required, so no request clears everyone's history.
- A visit that does not exist and one that belongs to someone else give the same 404 `no_such_visit`, so the answer does not say which.
- `day` is a UTC calendar day. The web app groups history by local day, so it clears ranges with `since`, an instant, and never sends `day`.

## History

- `POST /visits` stores the normalised address whatever its shape, because history shows what was typed. It is refused only when it normalises to nothing or to more than 253 characters.
- `title` and `exists` on a history item describe the address now, from one query per page of items. They are not stored with the visit.
- A visit may carry `from` (the page before) and, for `via: search` only, `query` (the words searched). They are copied at the time of the visit, not worked out later from the visit before, because that one may belong to another tab.
- Paging uses a cursor, not skip: the last item's `at` and `_id`, encoded. The next page is the visits strictly after it in `(at desc, _id desc)` order, so ties never repeat or drop and new visits never shift later pages. The query reads one ordered range of the `{ personId, at, _id }` index and stops after `limit + 1`; a test checks the plan has no sort stage.
- A cursor is decoded, encoded again and must come back identical, so junk is a 400 `invalid_cursor`. It is not tied to a person, which leaks nothing in an API with no sign in.

## Tests

- API tests run the real app (`createTestApp`) with `supertest` against a real MongoDB. Each spec file has its own database, `smallweb_test_<name>`, dropped afterwards, because Vitest runs files in parallel. The seed unit test owns `smallweb_test` and refuses any other. Pure logic (snippets, cursors, addresses) has unit tests without a database.

## Front end

### Routes

- Every stop is a real URL: `/` Home, `/b/<address>` a page (or Nowhere when nothing is there), `/search?q=`, `/history`, `/publish`. Refresh, deep links, bookmarks and the real browser's Back button all work because there is nothing to them but URLs.
- `cacheComponents` and `partialPrefetching` were removed from `next.config.ts`. Nothing is cached: every page is rendered on request from live API data, and what a person gets back on return is restored explicitly by the trail, so behaviour does not depend on what the router happened to keep. The toolbar's own links do not prefetch.
- The web app does not normalise addresses. What was typed or written in a link is sent whole as `/b/<encodeURIComponent(input)>`; the API returns the normalised address on both 200 and 404, and the page redirects to `/b/<normalised>` when it differs. One history entry either way.

### The trail is the tab's history

- The trail is the tab's real session history. Where the browser has the Navigation API it is read through it (`window.navigation`: `entries()`, `currentEntry`, `currententrychange`, `traverseTo`). So the toolbar's Back and Forward, the browser's own buttons, a mouse gesture and a keyboard shortcut all move along the same trail and can never disagree.
- The pure model in `lib/trail/model.ts` (visit, back, forward, jump, sync) is what the unit tests prove. At run time each browser event is fed through it and the result is checked against `navigation.entries()`; where they differ the browser wins.
- Only our own entries count. The key of the first entry seen in this tab is kept in `sessionStorage`; the trail starts there and Back is disabled there.
- Back, Forward and a click on a stop in the trail panel all go to the exact stop by its key: `navigation.traverseTo(key)` with the Navigation API, `history.go(delta)` without it.
- Dropped stops: going somewhere new from the middle of the trail makes the browser throw away the entries ahead. On every push the keys before and after are compared; the missing ones are the dropped stops, kept in `sessionStorage` and shown in the trail panel. Only the latest drop is remembered.
- Without the Navigation API (Firefox and Safari until recently) the same trail is kept by a second adapter behind the same interface (`lib/trail/navigation-adapter.ts`), so nothing above it differs: the stops, the dropped stops, every `via`, the jump from the panel, restore on return, and Back and Forward enabled only where there is a stop to go to. How: every history entry carries a key in `history.state`; the ordered keys, the current one and each entry's place in the tab's history are kept in `sessionStorage`. Next.js rewrites `history.state` on its own navigations (it keeps other keys only on the first render and on Back and Forward) but calls `window.history.pushState` and `replaceState` to do it, and supports others calling them, so both are wrapped: a push gets a new key, a replace keeps the key. A push is announced from the wrapper; Back and Forward are read from `popstate` by the key of the entry arrived at; a push from the middle cuts the list, which is how the dropped stops are known. Places are counted in the tab's whole history (from `history.length` at a document load, plus one per push), so a jump is right even with another site's entries in between.
- The same unit tests run against both adapters over one fake tab (`store.test.ts`, `navigation-adapter.test.ts`), and the end to end trail, restore, search and Nowhere specs run a second time with `window.navigation` removed.
- `history.state` holds only that key. Everything else is in `sessionStorage`, because Next.js owns the rest of the state.

### How an arrival gets its `via`

- A visit is recorded on arrival at an address (`/b/...`), whether or not anything is there. Home, Search, History and Publish are the browser's own pages and are never visits.
- `link`: a click inside a page, with `from`. `typed`: the browser's field, a direct load or deep link, and every shortcut the browser itself offers (Home's lists, "More by this author", a dropped stop reopened). `search`: a result on the Search screen, with `query`. `history`: a history row. `back_forward`: a traversal, with `from` when the stop left was an address.
- A reload records nothing. Every push, traversal and document load gets a sequence number and is handled once, so React running effects twice does not record twice.
- Opening the address you are already on makes no new stop and no new visit, like a real browser, which adds no history entry for the URL it is on.
- A visit that cannot be saved is ignored. Browsing must not break because history could not be written.

### What comes back on return, and where it is kept

- Per history entry, in `sessionStorage` under the entry's key (`smallweb:entry:<key>`): what the stop is (kind, address or query, title, author), how it was first reached (`via`, `from`, the words searched, the text of the link), the scroll offset of the page view, and any named data a screen stores for itself through `useEntryData` (meant for the search results snapshot).
- `sessionStorage` lasts exactly as long as the tab's history, survives a reload, and is not shared between tabs, which is what a trail needs.
- Scroll: the offset inside the page's frame is saved while scrolling (at most every 120 ms) and on leaving. On return by Back, Forward, a trail jump or a reload it is put back once the frame has loaded. A fresh navigation has a new entry key, so nothing is stored for it and it starts at the top.
- A page gone back to is the page that was left. What an address screen shows (title, sanitised HTML, author, dates, the author's other pages, or the fact that nothing lived there with its mentions) is kept with the stop, apart from the small record, under `smallweb:copy:<key>`. On arrival by Back, Forward or a trail jump the screen is drawn from that copy at once, at the saved scroll offset, without asking the server (`ReturnGate` in the layout draws it in place of the route). Why: the person asked to go back, not to see a newer page under the same stop.
- The server is then asked quietly. If the page has changed (`updatedAt`, title or HTML differ), was deleted, or a page was published where nothing was, the screen does not change: the strip gains a line, "As you left it. This page has changed since." (or "has been deleted since.", or "A page has been published here since."), with "Show latest", which draws the current version in place: same stop, no new visit, and that becomes the kept copy. If the check fails nothing is said.
- A fresh arrival (typed, a link, a search result, a history row) and a reload always show the latest, and write the copy.
- Storage limits: a copy over 600,000 characters is not kept; when `sessionStorage` is full, older copies are let go, and copies always give way to the trail's own records, so the trail is never lost to them. A stop with no copy falls back to fetching. Copies of stops dropped from the trail are removed (on every push and at every document load).
- The strip says "back to this stop" or "forward to this stop" after a traversal. After a reload it goes back to how the stop was first reached.
- Entries that are neither on the trail nor among the dropped stops are removed from `sessionStorage` on every push.

### Containing an author's HTML

- One component does it, `components/page-view/SandboxedPage.tsx`. Nothing else in the web app puts author HTML on screen.
- The HTML is shown in `<iframe sandbox="allow-same-origin" srcdoc="...">`. The sandbox value is exactly `allow-same-origin`. There is no `allow-scripts`, so nothing in the page runs: no script, no inline handler, no `javascript:` URL, no meta refresh. There is no `allow-forms`, `allow-popups` or `allow-top-navigation`, so the page cannot submit, open a window or move the tab.
- `allow-same-origin` is there so that our code, outside the frame, can read the frame's document to catch link clicks and to save and restore scroll. It is safe only because scripts are off. The two must never be combined.
- The `srcdoc` is a whole document we assemble: `<!doctype html><html><head><meta charset="utf-8">`, then the policy, then `<base target="_self">`, then the author's HTML in the body, unchanged. The policy is the first element after the charset, so it governs everything of the author's.
- The policy is `default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'`. Nothing loads from the network: no image, font, stylesheet, frame or request, CSS `url()` and `@import` included. Only the author's own inline CSS applies. This closes the gap the back end leaves open by not parsing CSS.
- Timing: the frame is `inert` (no click, focus or key reaches it) in the HTML the server sends and stays so until the link listener is attached to the document it shows, on every load. If a load ever leaves anything but our `srcdoc` document in the frame, it is made inert again and the document is put back. Every response of the app carries `frame-ancestors 'none'` and `X-Frame-Options: DENY` (`next.config.ts`), so the app cannot be drawn inside its own page view.
- From outside, a listener on the frame's document cancels every click on a link (`preventDefault`), whatever the button or modifier, and every form submit. A plain click reads the raw `getAttribute("href")` and calls `go(href, { via: "link" })`. The frame itself never navigates. `mouseover` and `focusin` on a link show "This link goes to ..." in our frame; `mouseout` and `focusout` clear it.
- Modified and middle clicks are cancelled and do nothing. The sandbox has no popups to give, and opening a new tab from our side was left out.
- A link to `#something` scrolls the frame to that element. A `mailto:` link does nothing.
- Nothing leaves the frame as markup. We read an href, a link's text and a scroll offset. No node is moved into our document, and there is no `dangerouslySetInnerHTML` anywhere in the web app. Titles, author names, link text and hrefs appear in our UI only as React text.
- A page cannot draw outside its frame: `position: fixed` stops at the frame's edge. The toolbar, the strip, the link readout and the trail panel are outside it. The strip is where a reader checks whose words they are reading.
- The publish time sanitiser in the API is a second layer. The front end does not rely on it.
- What authors lose on top of what the sanitiser removes: any network load from CSS (background images, web fonts, `@import`), links that open anything other than an address in this browser, and `target`.

### Who is browsing

- No accounts. The toolbar's "Browsing as" lists `GET /people`; the choice is kept in `localStorage` and decides whose visits are recorded and whose history is shown. The person is read at the moment a visit is recorded.
- Switching person does not touch the trail. The trail belongs to the tab; history belongs to the person.

### The one field

- One field, in the toolbar and (large) on Home, both for going to an address and for searching, because that is how every browser people use behaves. What keeps it honest:
  - The rule for telling an address from words is explicit and small: the text is an address when it has a dot and no whitespace. Nothing else is consulted.
  - An address is never guessed. Plain words get no "Go to the address" row and no ending is added for them: `.zz` is one invented ending among any number, and adding it would send people to an address they never typed.
  - How the person arrived is still recorded exactly: opening an address from the field is `typed`, a result opened on the Search screen is `search` with the words.
- The rows, in order: "Go to the address ..." when the text looks like an address; the pages that contain the typed letters, from `GET /suggest` 120 ms after the last keystroke; and always last "Search every page for ...".
- Suggestions and Search can disagree, on purpose. The list is a literal scan for the typed letters; Enter on the search row runs the ranked whole word search. So `ti` suggests several pages and a search for `ti` finds none. The list says "contain these letters" and the Search screen says "word" to keep the two apart.
- Enter follows the highlighted row: the address row when the text looks like an address, otherwise the first page, otherwise the search row. Pages left from an earlier text are never the default row, or a fast typist pressing Enter would open a page found for other letters. The highlighted row always says what Enter will do.
- It is a combobox (`role="combobox"`, `listbox`, `option`, `aria-activedescendant`). Escape first closes the list, then puts back what the field showed.

### Screens

- Home: "Wander", "Newly published" and "Who writes here" are shortcuts the browser offers, recorded as `typed`. "Pick up where you left off" reopens history and is `history`.
- Search: the words come from the URL and the results are fetched in the browser, so that a return can skip the request altogether.
- Restore on return: the results and the list of sites of a search are kept with its history entry in `sessionStorage`. Arriving at that entry again by Back, Forward or a trail jump draws from what was kept and asks nothing, so the person sees the list they left even if pages were published meanwhile. The scroll offset is kept with the entry too. A new search is a new entry and asks the server. A reload asks again.
- Search: the tag on a result ("In the title", "In the text") is worked out from the title and the snippet, because the API does not say where it matched. "Pages without this word" is `GET /sites` minus the results; opening one is `typed`.
- History: fetched for whoever is browsing, 50 at a time with the API cursor, more when the end of the list comes near. The filter field and the "Arrived by" chips narrow the rows already loaded, because the API has no filter; while a filter leaves the end of the list in view, older pages keep loading, so it ends up looking through the whole history. "Jump to a day" lists the loaded days with their counts.
- History: days and times are in the person's own time zone. A recorded `back_forward` visit does not say which way, so the row says "Returned". A row whose address has nothing at it now says so: `exists` and `title` describe the address now.
- On a return to the History entry the list is drawn at once as it was left (rows, filters, scroll offset), from `sessionStorage`, up to 500 rows. Then the newest page is fetched and the list is brought up to date: visits made since, such as the one made by opening a row, go on top, and rows already listed take the title and "not found" state the server gives now. When the list was scrolled, the offset is moved by the height of what was added, so the row the person was at stays where it was. If the newest page no longer reaches the rows that were kept (more than 50 visits since), the list starts again from that page. If the request fails the list stays as it was left, without a message.
- Publish: the browser checks only what is plain to see while typing. The server is the authority on addresses, titles and size, and a refusal is shown under the field it belongs to. Nothing typed is cleared.
- The preview is `SandboxedPage`, the same containment as a published page, fed the draft as typed and redrawn a quarter of a second after typing stops. Links in it are cancelled and lead nowhere. It shows the raw draft: the server's sanitiser removes more (images, forms), so those can show in the preview as inert boxes and be gone once published.
- Nowhere: an address with nothing at it is a stop like any other. It offers to publish there and shows up to three pages that mention the first label of the address.

### Editing, deleting and clearing

- The author of a page sees "Edit page" and "Delete page"; everyone else reads "Only <author> can edit or delete this page." Editing is the publish form at `/publish?edit=<address>` with the address and author locked: an address is the identity of a page.
- Deleting asks first in a native `<dialog>`. Afterwards Nowhere appears in place: no navigation, no new stop, no new visit.
- Pages are never cached on the server. An address screen returned to is drawn as it was left, with the notice above. For the browser's own lists that the router keeps (Home, the publish form), the tab counts its own publishes, saves and deletes (`lib/content-stamp.ts`); each screen notes the count with its history entry, and a return to an entry drawn at an older count asks the server again. Limit: for those lists, a change made in another tab or by another person is seen on the next fresh load, not on Back.
- Removing a history row can be undone. The server cannot undo a delete, so the `DELETE` is held back while the "Removed from history" toast is up; Undo cancels it. Leaving History or closing the tab sends what is waiting at once.
- There is one "Clear history" button, as in a browser. It asks how far back (the last hour, 24 hours, 7 days, or all), then names the exact moment the range starts from and asks again. The range is sent as `since`, an instant, so the person's time zone does not matter.

### Feedback and motion

- Toasts say that something changed or failed (published, saved, deleted, removed, refused and why). Typing, navigating and opening pages do not toast. A failure that repeats, such as a visit that cannot be recorded, is said once. Each toast is its own live region.
- Motion says what changed and never makes anyone wait: nothing is longer than 250 ms, and nothing the person is reading is moved. Every transition is declared inside `prefers-reduced-motion: no-preference`. Nothing of ours animates inside an author's page.

### End to end tests

- Playwright drives a real Chromium against the web dev server and a real API, on ports 3100 and 3101 and the database `smallweb_e2e`, so a run cannot touch a development server or the development data. The setup drops and seeds that database.
- What they prove: the trail through a walk, a branch and a reload; scroll restore inside the frame; the search snapshot; Nowhere as a stop and in History; the recorded `via`, `from` and `query` of every kind of arrival; history paging; publishing a hostile page and its containment; agreement with the real Back button; one visit per arrival and none for a reload.
- What they do not prove: other browser engines (the fallback is run in Chromium with the Navigation API removed, not in Firefox or WebKit), the production build, and screen reader output.

## Left out on purpose

- Sign in. People are names in a picker, so the author check and "whose history" are conveniences, not security.
- Revisions of a page, and drafts saved between visits.
- Images, media, scripts and forms in pages, and filtering CSS on the server (the frame's policy contains it).
- Non ASCII addresses and real top level domains.
- Exact phrases and excluded words in search; paging of search results and of the site list; a search engine.
- A history filter on the server: the web app filters the rows it has loaded.
- Opening a link in a new tab from inside a page: a modified or middle click does nothing.
- Indexes on `sites.authorId`, `visits.address`, `visits.from` and `visits.query`: nothing queries by them yet.

## Known limits

- Suggestions scan every page on every keystroke and stop scaling past a few thousand pages.
- The snippet's highlight is a guess at the index's stemmer.
- The seed overwrites whatever is published at a seed address.
- On Home and the publish form, a change made in another tab or by another person is seen on the next fresh load, not on Back.
- Without the Navigation API: entries of ours made before `sessionStorage` was cleared or blocked are unknown, so the trail then starts at the current stop; and after a `location.replace` style load from the middle of the trail the stops ahead are taken for dropped.
- A kept copy does not change the tab title, which the router sets from the page as it is now.
- A page restored from the browser's back/forward cache without a new document load is not recorded as a `back_forward` visit.
- Scroll is restored for the page view only. The browser's own pages restore what they need through `useEntryData`.
- The trail panel's stored state, the stored person and the trail arrive just after hydration, so they can flicker once on a full load. History and "Pick up where you left off" appear after hydration for the same reason.
- Only the latest drop is remembered, and dropped stops are forgotten when the tab closes.
