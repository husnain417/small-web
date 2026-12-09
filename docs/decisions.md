# Decisions

Each line is a decision made so far, or something knowingly left out.

## Domain

- A site is one page of HTML at a unique address, with a title and an author. The HTML is embedded in the site document because there is only ever one page.
- Publish only. No editing, no revisions, no deleting.
- A person is a unique name. No sign in, no passwords.
- "Author" is derived (a person who has sites), not a stored flag, so it cannot drift from the truth.
- A visit stores the address string, not a site id, so visits to addresses that never existed can be recorded.
- Back and forward arrivals are recorded as visits with `via: back_forward`. History is a log of arrivals, not a list of unique pages.
- Search will use one MongoDB `$text` index over `title` (weight 5) and `text` (weight 1). `text` is plain text taken from the HTML at publish time. No separate search engine.

## Addresses

- Shape: lowercase labels of `a-z`, `0-9` and hyphen, joined by single dots. At least two labels. Each label is 1 to 63 characters and does not start or end with a hyphen. 253 characters at most in total.
- No scheme, port, path, query or fragment. One address is one page.
- `normalizeAddress` trims, lowercases, drops a leading scheme such as `http://` and drops trailing slashes, and repeats until nothing changes. Normalising twice gives the same as once (`tidepool.zz/ /` becomes `tidepool.zz`). Everything that reads or writes an address calls it first.
- Two schemes in a row (`http://http://tidepool.zz`) are left as typed. That is not an address and the API does not guess which part was meant. Publishing it is refused, a visit to it is recorded as typed.
- `normalizeAddress` runs in time proportional to its input: it moves a start and an end index inwards and never rescans the string. Before that, anything over 2048 characters as sent is refused without being normalised: `invalid_address` on publish, `validation_failed` on visits. `GET /sites/:address` looks only at the first 2048 characters. One request cannot stall the server with a huge address.
- Length is always measured after normalising, on publish and on visits alike. `https://` plus a 253 character address is fine on both.
- `isValidAddress` checks the normalised form. A path or query is rejected, not silently cut off.
- Left out: non ASCII names and any check that the last label is a real top level domain. Invented ones such as `.zz` are the point.

## Sanitising HTML

- Pages are sanitised once, at publish time, with the `sanitize-html` package. The stored `html` is already clean. This is a second layer behind the sandboxed iframe on the front end, not a replacement for it.
- Kept: ordinary content tags (headings, paragraphs, lists, tables, `div`, `span`, `details`, `summary` and the like), `<style>` blocks, the `style`, `class`, `id`, `title`, `lang` and `dir` attributes, `a href`, and `colspan` and `rowspan` on table cells. Authors should keep ordinary HTML.
- Removed: `img`, `picture`, `source`, `video`, `audio` and `track`. There are no images or assets to host, and a remote image tells its server who is reading. The tag goes, alt text included.
- Removed: `script`, `iframe`, `object`, `embed`, `form` and all form controls, `base`, `meta`, `link`, every `on*` attribute, and any other tag or attribute not on the allow list.
- URLs may use `http`, `https` or `mailto`, or no scheme at all. `javascript:`, `data:` and protocol relative URLs are removed.
- Links are kept as the author wrote them, for example `href="tidepool.zz"`. The front end decides how to follow them.
- What authors lose: scripts, forms, images, audio and video, embedded frames, external stylesheets, `html`, `head` and `body` tags (style the page with a `body { }` rule in a `<style>` block instead), `svg` and `target` on links.
- Left out: CSS is not parsed or filtered. A style rule can still load a remote image or font through `url()` or `@import`, and `position: fixed` can cover the whole frame with an overlay. The backend stops neither. The front end's sandboxed iframe and its content security policy are what contain them: the sandbox keeps an overlay inside the page's own frame, and the policy blocks the network loads.
- A removed `img`, media or embed tag that had text touching it on both sides leaves a space, so `avocet<img>stilt` is stored and searched as `avocet stilt`, the two words a reader saw. Nothing is added when it already had a space or a tag beside it.
- A page with no visible text after sanitising (`<p></p>`, or only a `<style>` block) is allowed. It is an empty page, not an unsafe one. Only HTML with nothing at all left is refused.

## Search text

- `htmlToText` drops `script` and `style` content, strips tags, decodes entities and collapses whitespace. Inline tags (`span`, `em`, `b`, `a` and the like) do not separate words, so a drop cap or emphasis inside a word leaves it whole and searchable. Every other tag (blocks, `br`, table cells, unknown tags) does separate words.
- Adjacent inline elements with no space between them index as one word (`<b>red</b><i>shank</i>` is `redshank`). That matches what a browser shows. It is built on `sanitize-html` so there is one HTML parser, not two.

## Seed

- `pnpm seed` builds the API and runs `dist/seed/seed.js`. No TypeScript runner was added, because the decorators need a real compile and `nest build` is already there.
- Seed content goes through the same `normalizeAddress`, `sanitizeSiteHtml` and `htmlToText` as real publishing.
- Idempotent: people are upserted by `name`, sites by `address`, visits by a fixed `_id`. Running it twice changes nothing.
- Seeded `link` and `back_forward` visits have the page before in that person's trail as `from`, and seeded `search` visits have a `query` whose words are in the page they found. A re-run sets these on visits seeded before the fields existed, and removes a `from` or `query` a seeded visit should not have.
- Deterministic: every `_id` is fixed and every time is an offset from one constant. No clock, no random numbers.
- The seed never deletes. Sites and people a reviewer adds survive a second run. If a seed person's name already exists, the seed uses that person's existing id.
- The seed owns the seed addresses. Re-running resets a seeded site's own fields to the seed values, so a page somebody published at a seed address before seeding is overwritten. Other addresses are never touched.
- Indexes: the connection sets `waitForModelInit`, so the app and the seed start only after every index is built. A failed index build fails startup.

## API

- Validation happens at the edge with Zod schemas through Nest's `StandardSchemaValidationPipe`. Each schema sits in its feature's service file next to the limits it enforces. Unknown body fields are ignored, so a client cannot set `publishedAt` or `at`.
- One error shape for everything, `{ statusCode, code, message }` plus `details` or `address` where they apply. A global filter turns Nest's own errors (unknown route, unreadable JSON, body too large) into the same shape. `code` is the stable part.
- `configureApp` in `common/configure-app.ts` sets the body limit, CORS, the validation pipe and the error filter. `main.ts` and the HTTP tests both call it, so tests run the app as it is served.
- CORS allows only `WEB_ORIGIN`, as before. A JSON `POST` from that origin passes its preflight.
- A malformed address on `GET /sites/:address` is a 404 `no_such_address`, the same as an unknown one. To a browser a malformed address just leads nowhere. The body carries the normalised address so the page can say what was looked for.
- A malformed address on `POST /sites` is a 400 `invalid_address`, whatever its length: the author needs to be told.
- Only `application/json` bodies are accepted. A form encoded or plain text body is a 400 `bad_request`. A plain HTML form on any web page can post without a CORS preflight, so reading one would let any site write here.
- An unknown charset or content encoding is a 415, also with the code `bad_request`: the body could not be read as JSON.
- Titles: tabs and line breaks become spaces, other control characters and null bytes are removed, then the title is trimmed. It must then have at least one visible character and at most 200. Spaces, zero width and other format characters, lone combining marks, and the characters that render blank (Hangul fillers U+115F, U+1160, U+3164, U+FFA0 and the empty Braille pattern U+2800) do not count as visible.
- Bidi override characters in a title are kept as they are. The front end decides how to show them. Markup in a title is kept as plain text; the front end must print it as text.
- `GET /people` sorts by name without regard to case.
- Every `GET` endpoint refuses query parameters it does not know with 400 `validation_failed`, through one shared strict query schema (`common/query.ts`). `/search?Q=tide` is an error instead of a silent empty result.
- The JSON only rule applies to `POST`, the only method that takes a body. A `GET` is never refused for a stray body or content type.
- An id that is well formed but belongs to nobody is a 400 `no_such_person` on every endpoint, `GET /visits` included, so clients handle one case. A malformed id is a 400 `validation_failed`.
- The 200 KB limit on HTML counts UTF-8 bytes of what was submitted, before sanitising. The JSON body limit is 1 MB because JSON escaping makes a 200 KB page longer on the wire. Over 200 KB but under 1 MB is a 400, over 1 MB is a 413.
- HTML with nothing left after sanitising (for example only a `<script>`) is refused with 400 `empty_page` instead of storing an empty page.
- A taken address is detected by the unique index, not by looking first. The insert's duplicate key error becomes a 409, so of several simultaneous publishes exactly one wins.
- `GET /sites` returns every site. Left out: paging, because the site list is small.
- `siteCount` on `GET /people` is counted with a `$lookup` on `sites.authorId`, which has no index. Fine for a handful of people and sites. Add `{ authorId: 1 }` when either grows.
- The author name on a site is looked up at read time, not copied into the site.

## Search

- Computed by MongoDB with `$text` on the existing index. Sorted by `textScore`, then by address so equal scores always come in the same order. 20 results at most, no paging.
- The user can type words, nothing else. Before the query reaches MongoDB it is cut down to its words, joined by spaces. A word is a run of letters, digits and underscores, with apostrophes inside it kept, because the index keeps `o'clock`, `snake_case_name` and `__dunder__` whole. Underscores alone are not a word. So `"sea glass"` is the two words `sea glass`, and `-crab` is the word `crab`. Left out on purpose: exact phrases and excluding a word. They would need explaining in the UI, the snippet could not show why a phrase matched, and a stray quote or hyphen would silently change the results.
- Any word may match (MongoDB's `$text` is an OR). More matching words give a higher score.
- A blank query, or one with no letter or digit, returns no results with status 200 and does not touch the database.
- The snippet is built in the service from the stored plain `text`, never from HTML. It is a list of `{ text, match }` segments so the front end highlights without injecting HTML.
- The snippet is about 160 characters: up to 50 before the first matching word, the rest after, cut at word boundaries, with `…` where text was cut.
- The index stems words and the API cannot ask it which words matched. So the snippet marks a page word when either rule holds. One: both have the same rough stem, made by dropping one ending (`ing`, `ed`, `es`, `s`) and a doubled last letter, so `running` marks `run` and `swimming` marks `swim`. Two: they start the same and differ only in a short ending (at least `length - 3` and at least 3 shared leading characters, at most 3 more after), so `walking` marks `walks` and `stories` marks `story`. Accents are ignored, as the index ignores them. This is a guess at the stemmer, not the stemmer: it can mark a word the index did not match (`season` for `sea`) or miss an irregular form (`ran` for `running`). Ranking is not affected.
- The index ignores a fixed list of English stop words (`the`, `of`, `don't`). The snippet carries a copy of that list, taken whole from the MongoDB server source (`src/mongo/db/fts/stop_words_english.txt`, 174 words), and neither centres on nor marks those words, so `the tide` shows `tide`. Words not on it (`can`, `will`, `just`, `now`) are searched by the index and marked by the snippet.
- When no word can be found in the text (the hit was in the title), the snippet is the start of the text with nothing marked.

## History

- `POST /visits` stores the normalised address whatever its shape, because history shows what was typed. It is refused only when, once normalised, it is empty (`http://`) or over 253 characters.
- `title` and `exists` on a history item describe the address now, from one query for all the addresses on the page. They are not stored with the visit.
- Paging uses a cursor, not skip. The cursor is the last item's `at` in milliseconds and its `_id`, joined by `_` and base64url encoded. Clients must treat it as opaque. Anything else is a 400 `invalid_cursor`: the cursor is decoded, encoded again and must come back identical, so junk appended or inserted is refused.
- The next page is the visits strictly after the cursor in `(at desc, _id desc)` order. Visits with the same `at` are ordered by `_id`, so ties never repeat or drop. New visits are always newer than the cursor, so they never shift later pages.
- The query is written as `at <= cursor.at` plus an `$or` that drops the ties already served. The bound on `at` lets MongoDB read one ordered range of the `{ personId, at, _id }` index and stop after `limit + 1`. A test checks the plan has no sort stage.
- The server fetches `limit + 1` to know whether a next page exists. `limit` is 1 to 100, 50 by default, in plain decimal digits only (`5`, not `1e1`, `0x10`, `+5` or ` 5 `). Leading zeros are accepted (`007` is 7). `limit[]=5` is an unknown parameter and so a 400, not a silent default.
- A visit may carry `from` (the page the person was on before) and, for `via: search` only, `query` (the words searched), so history can say how they arrived. Both are optional and stored only when sent; the API returns them as `null` otherwise, so every item has one shape. They are copied at the time of the visit, not worked out later from the visit before, because that one may belong to another tab.
- `from` follows the `address` rule exactly (normalised, 1 to 253, any shape, need not exist). `query` is trimmed, 1 to 200 characters, and otherwise kept as typed. A `query` with any other `via` is a 400 `validation_failed` on the `query` field, not silently dropped, and so is `null` for either field: leave the key out.
- The cursor is not tied to a person. Sent with another `personId` it pages that person's history from the same instant, which leaks nothing in an API with no sign in.

## Tests

- The seed test needs MongoDB on `localhost:27017`. It uses only the `smallweb_test` database, refuses to run against any other, and drops it afterwards.
- HTTP tests run the real app (built by `createTestApp` in `common/test-app.ts`) with `supertest` against a real MongoDB. Each spec file has its own database, `smallweb_test_<feature>`, and drops it afterwards, because Vitest runs files in parallel. None of them is the seed test's `smallweb_test`.
- Pure logic (the snippet builder, the cursor) has unit tests without a database.
- The scaffold end to end test only covered the sample controller, so it was removed with it, along with its config and script.

## Front end

### Routes

- Every stop is a real URL: `/` Home, `/b/<address>` a page (or Nowhere when nothing is there), `/search?q=`, `/history`, `/publish`. Refresh, deep links, bookmarks and the real browser's Back button all work because there is nothing to them but URLs.
- The toolbar is drawn by the root layout, so it is the same on every route. Each page renders one `Screen`, which draws the strip, the content area and the trail panel. Pages are server components that fetch from the API; the interactive parts are client components.
- `cacheComponents` and `partialPrefetching` were removed from `next.config.ts`. Nothing is cached: every page is rendered on request from live API data, and what a person gets back on return is restored explicitly by the trail, so behaviour does not depend on what the router happened to keep. The toolbar's own links do not prefetch.
- The web app does not normalise addresses. What was typed or written in a link is sent whole as `/b/<encodeURIComponent(input)>`; the page asks `GET /sites/:address`, which returns the normalised address on both 200 and 404. If it differs from the URL, the server redirects to `/b/<normalised>`. On a direct load that is an HTTP 307, on an in-app navigation the router lands on the normalised URL: either way one history entry (checked in a real browser).
- An address that normalises to nothing (for example `http://`) is shown as Nowhere under the URL as typed, without a redirect. Recording that visit is refused by the API and the refusal is ignored.

### The trail is the tab's history

- The trail is not a list the app keeps. It is the tab's real session history, read through the Navigation API (`window.navigation`: `entries()`, `currentEntry`, `currententrychange`, `traverseTo`). So the toolbar's Back and Forward, the browser's own buttons, a mouse gesture and a keyboard shortcut all move along the same trail and can never disagree.
- The pure model in `lib/trail/model.ts` (visit, back, forward, jump, sync) is what the unit tests prove. At run time each browser event is fed through that model and the result is then checked against `navigation.entries()`; where they differ the browser wins.
- Only our own entries count. The tab may hold entries from before the app was opened, and `navigation.canGoBack` would be true for them. The key of the first entry seen in this tab is kept in `sessionStorage`; the trail starts there and Back is disabled there. If the person uses the real Back button to go behind it within this origin, the trail grows to start at that entry.
- Back, Forward and a click on a stop in the trail panel all call `navigation.traverseTo(key)` for the exact stop, never `history.go(n)`.
- Dropped stops: when the person goes somewhere new from the middle of the trail the browser throws away the entries ahead. On every push the keys before and after are compared; keys that are gone are the dropped stops. The most recent drop (the stops, where each was, and the stop the person set off from) is kept in `sessionStorage` and shown in the trail panel. The key list is stored too, so a drop caused by a full page load (typing in the real address bar from the middle) is also noticed. Only the latest drop is remembered.
- Without the Navigation API the app degrades: Back and Forward call `history.back()` and `history.forward()` and stay enabled, visits are still recorded (a `popstate` is a traversal, any other URL change is a push), and the trail panel says it can only show the current stop. Scroll and stop data are then keyed by URL.
- Nothing is kept in `history.state`. Next.js owns it and overwrites it.

### How an arrival gets its `via`

- A visit is recorded on arrival at an address (`/b/...`), whether or not anything is there. Home, Search, History and Publish are the browser's own pages and are never visits.
- Code that opens an address calls `go(address, { via, query })`. It notes the intent in memory and pushes the route. The store attaches the waiting intent to the very next push; the screen that then mounts records the visit.
- `link`: a click inside a page, with `from` set to the address the person was on. `typed`: the address bar, a direct load or deep link of `/b/...`, and any push that no code announced. `search`: a search result, with `query`. `history`: a history row. `back_forward`: the Navigation API said `navigationType === "traverse"` (or the document was loaded by a history traversal), with `from` set to the address left, when it was an address.
- `from` is sent only for `link` and `back_forward`, `query` only for `search`, and neither key is sent when there is nothing to say, because the API refuses `null`.
- A reload records nothing: the document load type is `reload`.
- No double recording: every push, traversal and document load gets a sequence number (a replace does not), and the store handles each number once. React running effects twice, re-renders, and Next.js rewriting the entry do not record again. Checked in a real browser in development mode, where effects do run twice.
- During Back or Forward the URL changes before the old screen is replaced. A screen is only taken for the arrival when it belongs to the URL now showing, so the page being left is never recorded as the page arrived at.
- "More by this author" in the trail panel and a dropped stop reopened from the panel are shortcuts the browser offers, not links in a page. They are recorded as `typed`.
- Visiting the address you are already on (a page linking to itself) is a new stop and a new visit.
- An intent whose navigation never arrives is dropped at the next traversal and never pinned on a later navigation.
- A visit that cannot be saved (API down, address refused) is ignored. Browsing must not break because history could not be written.

### What comes back on return, and where it is kept

- Per history entry, in `sessionStorage` under the Navigation API entry key (`smallweb:entry:<key>`): what the stop is (kind, address or query, title, author), how it was first reached (`via`, `from`, the words searched, the text of the link), the scroll offset of the page view, and any named data a screen stores for itself through `useEntryData` (meant for the search results snapshot).
- `sessionStorage` lasts exactly as long as the tab's history, survives a reload, and is not shared between tabs, which is what a trail needs.
- Scroll: the offset inside the page's frame is saved while scrolling (at most every 120 ms) and on leaving. On return by Back, Forward, a trail jump or a reload it is put back once the frame has loaded. A fresh navigation has a new entry key, so nothing is stored for it and it starts at the top.
- The page itself is fetched again on return. Pages cannot be edited, so it is the same page.
- The strip says "back to this stop" or "forward to this stop" after a traversal. After a reload it goes back to how the stop was first reached.
- Entries that are neither on the trail nor among the dropped stops are removed from `sessionStorage` on every push.

### Containing an author's HTML

- One component does it, `components/page-view/SandboxedPage.tsx`. Nothing else in the web app puts author HTML on screen.
- The HTML is shown in `<iframe sandbox="allow-same-origin" srcdoc="...">`. The sandbox value is exactly `allow-same-origin`. There is no `allow-scripts`, so nothing in the page runs: no script, no inline handler, no `javascript:` URL, no meta refresh. There is no `allow-forms`, `allow-popups` or `allow-top-navigation`, so the page cannot submit, open a window or move the tab.
- `allow-same-origin` is there so that our code, outside the frame, can read the frame's document to catch link clicks and to save and restore scroll. It is safe only because scripts are off. The two must never be combined.
- The `srcdoc` is a whole document we assemble: `<!doctype html><html><head><meta charset="utf-8">`, then the policy, then `<base target="_self">`, then the author's HTML in the body, unchanged. The policy is the first element after the charset, so it governs everything of the author's.
- The policy is `default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'`. Nothing loads from the network: no image, font, stylesheet, frame or request, CSS `url()` and `@import` included. Only the author's own inline CSS applies. This closes the gap the back end leaves open by not parsing CSS.
- From outside, a listener on the frame's document cancels every click on a link (`preventDefault`), whatever the button or modifier, and every form submit. A plain click reads the raw `getAttribute("href")` and calls `go(href, { via: "link" })`. The frame itself never navigates. `mouseover` and `focusin` on a link show "This link goes to ..." in our frame; `mouseout` and `focusout` clear it.
- Modified and middle clicks are cancelled and do nothing. The sandbox has no popups to give, and opening a new tab from our side was left out.
- A link to `#something` scrolls the frame to that element. A `mailto:` link does nothing.
- Nothing leaves the frame as markup. We read an href, a link's text and a scroll offset. No node is moved into our document, and there is no `dangerouslySetInnerHTML` anywhere in the web app. Titles, author names, link text and hrefs appear in our UI only as React text.
- A page cannot draw outside its frame: `position: fixed` stops at the frame's edge. The toolbar, the strip, the link readout and the trail panel are outside it. The strip is where a reader checks whose words they are reading.
- The publish time sanitiser in the API is a second layer. The front end does not rely on it.
- What authors lose on top of what the sanitiser removes: any network load from CSS (background images, web fonts, `@import`), links that open anything other than an address in this browser, and `target`.

### Who is browsing

- No accounts. The toolbar's "Browsing as" lists `GET /people`; the choice is kept in `localStorage` (`smallweb:person`) and defaults to the first person by name. It decides whose visits are recorded and, in part 2, whose history is shown.
- Switching person does not touch the trail. The trail belongs to the tab; history belongs to the person.
- The person is read at the moment a visit is recorded, so a visit goes to whoever is selected then.
- If the API cannot be reached when the app loads, the list is empty, nobody is browsing and nothing is recorded. Pages that need the API show "The Small Web is out of reach" under the toolbar, with a retry.

### Differences from the B design, on purpose

- The strip shows a trail position counter ("trail 3 of 3") before the page kind label.
- The Trail toggle is a labelled button. It is switched on only where the panel shows (pages, Nowhere, search); elsewhere it is inert and says why in its tooltip. The choice is kept in `localStorage` (`smallweb:trail-panel`), on by default.
- "Search" everywhere, never "Index".
- No per site coloured dots. The strip keeps one neutral mark: filled for an author's page, hollow for the browser's own.
- Divider rules stop where their content stops.
- The browser's own pages opened from our controls show "Toolbar" as their arrival word on the trail, because "Typed" would not be true.
- The Back and Forward line under the trail names the stop numbers in both directions ("Forward leads to stop 4").
- The dropped stops note says which stop the person set off from, not what they did there.

### Knowingly left out

- The trail panel and the trail toggle are drawn open by the server; a stored "off", the stored person and the trail itself arrive just after hydration, so they can flicker once on a full load.
- Only the latest drop is remembered, and dropped stops are forgotten when the tab closes.
- A page restored from the browser's back/forward cache without a new document load is not recorded as a `back_forward` visit.
- Nowhere says "the address is free" for every address. An address with the wrong shape is refused later, by the publish form. The web app does not check shapes because it does not re-implement address rules.
- Nowhere's sentence about where the person came from depends on the trail, so it is absent in the server's HTML and appears after hydration.
- Opening a link in a new tab from inside a page (modified or middle click) does nothing.
- Without the Navigation API there is no trail list, no drop detection, and an address visited twice in a row is recorded once.
- Scroll is restored for the page view only. The browser's own pages restore what they need through `useEntryData` in part 2.
- No end to end tests in part 1. The behaviours above were checked by hand in headless Chromium; part 2 adds browser tests.
