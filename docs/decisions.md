# Decisions

Each line is a decision made so far, or something knowingly left out.

## Domain

- A site is one page of HTML at a unique address, with a title and an author. The HTML is embedded in the site document because there is only ever one page.
- Publishing was at first all there was: no editing, no deleting. Both are in now, for the author only (see "Editing and deleting"). Still no revisions: an update replaces the page.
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
- CORS allows only `WEB_ORIGIN`, as before. A JSON `POST` or `PUT` and a `DELETE` from that origin pass their preflight.
- A malformed address on `GET /sites/:address` is a 404 `no_such_address`, the same as an unknown one. To a browser a malformed address just leads nowhere. The body carries the normalised address so the page can say what was looked for.
- A malformed address on `POST /sites` is a 400 `invalid_address`, whatever its length: the author needs to be told.
- Only `application/json` bodies are accepted. A form encoded or plain text body is a 400 `bad_request`. A plain HTML form on any web page can post without a CORS preflight, so reading one would let any site write here.
- An unknown charset or content encoding is a 415, also with the code `bad_request`: the body could not be read as JSON.
- Titles: tabs and line breaks become spaces, other control characters and null bytes are removed, then the title is trimmed. It must then have at least one visible character and at most 200. Spaces, zero width and other format characters, lone combining marks, and the characters that render blank (Hangul fillers U+115F, U+1160, U+3164, U+FFA0 and the empty Braille pattern U+2800) do not count as visible.
- Bidi override characters in a title are kept as they are. The front end decides how to show them. Markup in a title is kept as plain text; the front end must print it as text.
- `GET /people` sorts by name without regard to case.
- Every `GET`, `PUT` and `DELETE` endpoint refuses query parameters it does not know with 400 `validation_failed`, through one shared strict query schema (`common/query.ts`). `/search?Q=tide` is an error instead of a silent empty result.
- The JSON only rule applies to `POST` and `PUT`, the methods that take a body. A `GET` or `DELETE` is never refused for a stray body or content type; the body is ignored.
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

## Suggestions

- `GET /suggest` exists because the text index behind `/search` matches whole stemmed words: `ti` finds nothing there. Suggestions must answer every keystroke, so they match the typed characters as a substring of the title, the address or the plain text, in any case. `/search` stays the ranked word search on the index.
- It is a scan: MongoDB tests a case insensitive `$regex` against every site, and no index can help a substring in the middle of a field. That is acceptable for a few hundred small pages and it does not scale. The cost grows with the total size of all page text, on every keystroke. Past a few thousand pages this needs something else (a prefix or n-gram index, or a search engine). No new index was added.
- The typed text is never a pattern. One helper, `escapeRegex` in `search/literal.ts`, puts a backslash before every character that has a meaning in a regular expression (`\ ^ $ . * + ? ( ) [ ] { } |`) and writes a null byte as `\x00`, because MongoDB cannot store one in a pattern. What reaches MongoDB is that escaped text behind a fixed `(*UCP)` prefix of ours, which makes the case rule cover letters beyond ASCII. So the user cannot add wildcards, groups, repeats or anchors, and a literal has no backtracking to make slow. The same helper builds the JavaScript expression that ranks and marks, so both sides agree on what matched. `q` must be one string (`q[$ne]=` is an unknown parameter, a 400), so no operator can be sent either.
- `q` is trimmed and may be 100 characters. Blank is 200 with no results and no database call, the same policy as `/search`. `limit` is 1 to 10, 6 by default, parsed by the same strict rule as `GET /visits` (`limitSchema` in `common/query.ts`).
- Ranking is decided in the service, in six tiers: the title starts with the query; a word in the title starts with it (the character before is not a letter or digit); the address starts with it; the title contains it; the address contains it; only the text contains it. Within a tier the order is by title, then address, compared by character code, so it is always the same. `matchedIn` names the field of the tier.
- Two reads, not one. Title and address matches are read first, 50 at most in title then address order, with only the first 240 characters of their text (their snippet is the start of the text). Text only matches rank below all of those, so they are read only when places are left, already in final order and only as many as needed. A two letter query matches the text of most pages; one capped read of everything would push the title matches out of the cap.
- The limit of that: with more than 50 title or address matches, only the first 50 by title are ranked, so a better tier beyond them is missed. `total` is a separate `countDocuments` with the full filter and is always the true count.
- Author names come from one query for all results.
- The snippet is 120 characters with up to 40 before the first occurrence, less when the query is long so that it fits. It shares the cutting and ellipsis code with the `/search` snippet (`cutSnippet` in `search/snippet.ts`); only what counts as a hit differs: exact characters here, stemmed words there. Occurrences are marked left to right without overlap.
- While sharing that code, one case changed for both snippets: in a text with no space after the cut (a script written without spaces) the window used to fall back to the start of the text and could grow to the whole page. It now stays where it was cut.
- MongoDB and JavaScript both fold case one character to one character, but their tables are not guaranteed identical for rare letters. If MongoDB matches a title or address that JavaScript does not, the site is ranked in the last tier with an unmarked snippet instead of being dropped.

## Editing and deleting

- Editing and deleting a page was first left out and is now in: `PUT /sites/:address` and `DELETE /sites/:address`, limited to the page's author. Anyone else gets a 403 `not_author`.
- There is no sign in, so "the author" means "whoever is browsing as that person". Anyone can pick any person in the picker and send that id. This is a known limit. The author check stops mistakes, it is not security.
- An update replaces the title and HTML through the same validation, sanitising and text extraction as publishing (one shared code path). The address cannot change. `publishedAt` stays; `updatedAt` is set, and is `null` in the API until the first update. No revisions are kept.
- The checks run in a fixed order: the fields, then the address (404 `no_such_address`), then the person (400 `no_such_person`), then the author (403 `not_author`).
- Deleting a page keeps everyone's history of it, other people's included. History is a record of what happened. Those items report `exists: false` and `title: null`, like any address with nothing at it.
- A deleted address is free again, for anyone. A page published there later is a new site with a new `publishedAt`.
- History can be deleted per entry (`DELETE /visits/:id`), per day or entirely (`DELETE /visits`, with or without `day`), and only for the given person. `personId` is required on both, so no request clears everyone's history.
- A visit that does not exist and a visit that belongs to someone else give the same 404 `no_such_visit`, so the answer does not say which. An unknown `personId` gets that 404 too on this one endpoint, for the same reason.
- `day` is a UTC calendar day in strict `YYYY-MM-DD`, from `00:00:00.000` to `23:59:59.999`. A date that does not exist (`2026-02-30`) is a 400. The front end groups history by its own idea of a day; if that is local time, its day and this one differ near midnight.
- Clearing an empty history is a 200 with `deleted: 0`. Deleting a single visit twice is a 404 the second time.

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
- `link`: a click inside a page, with `from` set to the address the person was on. `typed`: the browser's field (an address typed, or a page picked from its list), a direct load or deep link of `/b/...`, and any push that no code announced. `search`: a search result, with `query`. `history`: a history row. `back_forward`: the Navigation API said `navigationType === "traverse"` (or the document was loaded by a history traversal), with `from` set to the address left, when it was an address.
- `from` is sent only for `link` and `back_forward`, `query` only for `search`, and neither key is sent when there is nothing to say, because the API refuses `null`.
- A reload records nothing: the document load type is `reload`.
- No double recording: every push, traversal and document load gets a sequence number (a replace does not), and the store handles each number once. React running effects twice, re-renders, and Next.js rewriting the entry do not record again. Checked in a real browser in development mode, where effects do run twice.
- During Back or Forward the URL changes before the old screen is replaced. A screen is only taken for the arrival when it belongs to the URL now showing, so the page being left is never recorded as the page arrived at.
- "More by this author" in the trail panel and a dropped stop reopened from the panel are shortcuts the browser offers, not links in a page. They are recorded as `typed`.
- Opening the address you are already on (typing it again, or a page linking to itself) makes no new stop and records no new visit: the page is simply shown again. On purpose, and like a real browser, which adds no history entry for the URL it is already on. `go()` asks the router for the same URL, the router pushes nothing, so there is no arrival to record. An end to end test pins it. The same address reached from another stop is a new stop and a new visit as always.
- An intent whose navigation never arrives is dropped at the next traversal and never pinned on a later navigation.
- A visit that cannot be saved (API down, address refused) is ignored. Browsing must not break because history could not be written.

### What comes back on return, and where it is kept

- Per history entry, in `sessionStorage` under the Navigation API entry key (`smallweb:entry:<key>`): what the stop is (kind, address or query, title, author), how it was first reached (`via`, `from`, the words searched, the text of the link), the scroll offset of the page view, and any named data a screen stores for itself through `useEntryData` (meant for the search results snapshot).
- `sessionStorage` lasts exactly as long as the tab's history, survives a reload, and is not shared between tabs, which is what a trail needs.
- Scroll: the offset inside the page's frame is saved while scrolling (at most every 120 ms) and on leaving. On return by Back, Forward, a trail jump or a reload it is put back once the frame has loaded. A fresh navigation has a new entry key, so nothing is stored for it and it starts at the top.
- The page itself is fetched again on return, so an update by its author shows.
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
- The Trail toggle is a labelled button and works on every screen: Home, a page, Nowhere, Search, History and Publish all have the trail panel at their right. The choice is kept in `localStorage` (`smallweb:trail-panel`), on by default, and so carries from screen to screen. An earlier version showed the panel only beside pages, Nowhere and search and left the button inert elsewhere (the gate was `routeHasTrailPanel` in `trail-panel-state.ts`); on Home that read as a broken button, so the gate is gone. On a screen that is not an author's page the panel has the trail and no "About this page".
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

### The one field

- One field, not two. The toolbar had an address field and a separate "Search all pages" field, and Home had a third field that did both. Now there is one component, `Omnibox`, in the toolbar and (large) on Home, for both going somewhere and searching.
- This is a judgement call against the letter of the brief, which says an address "is the only thing typed into the address bar". We chose one field because that is how every browser people use behaves, and the owner asked for it after using the app. What keeps it honest:
  - The rule for telling an address from words is explicit and small: the text is an address when it has a dot and no whitespace (`looksLikeAddress`). Nothing else is consulted.
  - An address is never guessed. Plain words get no "Go to the address" row and no ending is added for them.
  - How the person arrived is still recorded exactly: opening an address from the field is `typed`, a result opened on the Search screen is `search` with the words.
- At rest the field shows the normalised address on a page or Nowhere, under a small ADDRESS label; the words on Search, without the label; nothing on Home, History and Publish. The label and the monospace face mean "this is the address of what is on screen" and nothing else, so they go as soon as the person types. Focus selects everything.
- The rows, in order: "Go to the address ..." when the text looks like an address, with "a page lives there" or "nothing lives there yet"; the pages that contain the typed letters, under "N of M pages contain these letters" (N listed, M the server's `total`); and always last "Search every page for ...".
- The pages come from `GET /suggest?q=&limit=6`, asked 120 ms after the last keystroke. A request for text that has since changed is aborted and an answer that still arrives for it is dropped. Nothing is asked for an empty field. A failed request is not announced, no toast per keystroke: the address row and the search row are what is left.
- Suggestions and Search can disagree, on purpose. The list is a literal scan for the typed letters anywhere in a title, an address or a page's text (`/suggest`). Enter on the search row runs the ranked whole word search on the text index (`/search`). So the letters `ti` suggest several pages, and a search for `ti` finds none. The header says "contain these letters" and the Search screen says "word" to keep the two apart.
- The default highlighted row, which is what Enter follows: the address row when the text looks like an address; otherwise the first page when there is one; otherwise the search row. So `ti` and Enter opens the best match, as in a search engine, and the search is one arrow key up (the list wraps) or a click away. The highlighted row carries the Return key and says what it will do ("to go there", "to open it", "to search").
- The list does not flicker: the pages of the last answer stay until the next answer replaces them. While they are from an earlier text they are never the default row; the search row is. Otherwise a fast typist pressing Enter would open a page found for other letters. The cost is that the highlight moves from the search row to the first page when the answer arrives. A row the person moved to with the arrow keys or the pointer stays highlighted by what it is, not by its position.
- That also means what Enter does on plain words depends on whether the answer has arrived: before it, Enter searches; after it, Enter opens the first page. The hint on the highlighted row always says which.
- Enter with the list closed (after Escape) follows no row: an address is gone to, anything else is searched for. Enter on an empty field goes Home.
- Escape has two stages: the first closes the list and keeps the text, the second puts back what the field showed and leaves it. Leaving the field any other way puts it back too, in both sizes, so the toolbar never shows as an address something that is not the address of the screen.
- "a page lives there" compares the typed text, lowercased, with the addresses in the answer and, on Home, in the list of sites fetched with the page. No request is made for it. The web app does not normalise addresses, so `HTTP://Tidepool.zz/` says "nothing lives there yet" and still opens the page.
- A page row marks the typed letters where the server says they were found (`matchedIn`): in the title, in the address, or only in the snippet. The snippet goes through the same `Snippet` component as the results page. Titles, addresses, snippets and the typed text are printed as text only.
- Every way of opening an address from the field is recorded as `typed`: the address row, Enter on an address, and a page row. The person typed and picked it. This is the same rule as the other shortcuts the browser offers ("More by this author", a dropped stop, Home's lists), which are `typed` as well; only a result on the Search screen is `search`.
- It is a combobox (`role="combobox"` on the field, `listbox` and `option` on the list, `aria-activedescendant`). Arrow keys wrap, Enter follows, a click follows. The Home and End keys are left to the text.
- The list is opaque, has a shadow and is drawn above the strip, the trail panel and an author's page (`z-30`; the toolbar clips nothing). Under the toolbar the window does not scroll, so on a short window the list scrolls itself. An end to end test checks that a row over the author's frame takes a real click.
- The toolbar's Home control is a house after Back and Forward. The book that stood first did not read as "home" and is gone.

### Home

- Home fetches `GET /sites` once on the server. Its field is the one field in its large size (see "The one field").
- While the list is open the three lists under it are hidden, so nothing reads through or around the list.
- "Wander", "Newly published" and the addresses under "Who writes here" are shortcuts the browser offers, so they are recorded as `typed`, by the same rule as "More by this author". "Pick up where you left off" reopens history and is `history`.
- The sentence under the wordmark counts the sites and the people who have at least one page.

### Search

- The words come from the URL. The results are fetched in the browser, not on the server, so that a return can skip the request altogether.
- Restore on return: the results and the list of sites of a search are kept with its history entry in `sessionStorage`. Arriving at that entry again by Back, Forward or a trail jump draws from what was kept and asks nothing, so the person sees the list they left even if pages were published meanwhile. The scroll offset is kept with the entry too. A new search is a new entry and asks the server. A reload asks again.
- Searching the same words again from the results page does not make a new stop (the router does not push the URL it is already on), so it shows the same list. Reload to ask again.
- The tag on a result is worked out from the title, because the API does not say where it matched: "In the title and the text" when a query word is in the title and the snippet has a marked word, "In the title" when nothing is marked in the snippet, otherwise "In the text". A query word counts as in the title when the title contains its letters, which is looser than the index (it matches whole words by their stem).
- The snippet is printed from the API's segments as React text, matches inside `<mark>`. Nothing is parsed as HTML.
- A search result has no author in the API, so author names come from `GET /sites`.
- "Pages without this word" is `GET /sites` minus the results. Opening one is recorded as `typed`: it is not a result of the search.
- Left out: paging. The API returns 20 results at most.
- The trail panel says what a search stop found: "5 pages found", "1 page found", "no pages found". The count is noted on the stop when the results arrive and kept with the rest of the stop in `sessionStorage`, so it is there after Back, Forward and a reload. Until it is known the line reads "search results".
- A snippet that ends with sentence punctuation and then the ellipsis ("handkerchiefs.…") is shown with the ellipsis alone. Only the web app does this, when it prints the snippet; the API's text is unchanged.

### History

- Fetched in the browser for whoever is browsing, 50 at a time with the API cursor. The next page is asked for when the end of the list comes within 400 pixels of view. The list ends with a plain line that says how many visits there are in all.
- The filter field and the "Arrived by" chips narrow the rows already loaded. They do not ask the server, because the API has no filter. Limit: a match in a page not yet loaded is not shown until that page loads. While a filter leaves the end of the list in view, older pages keep loading, so a filter ends up looking through the whole history.
- "Jump to a day" lists the days of the loaded, filtered rows with their counts.
- Days and times are in the person's own time zone (publish dates stay in UTC). They are only rendered in the browser.
- A recorded `back_forward` visit does not say which way, so the row says "Returned" and "came back from X", not "Back".
- The detail of a row is never cut off. A long address or search wraps onto a second line and that row grows.
- A row whose address has nothing at it now says "Nothing at this address" with a NOT FOUND tag. `exists` and `title` describe the address now, not at the time of the visit.
- Opening a row is `go(address, { via: "history" })`: a new arrival and a new stop, never a traversal.
- On a return to the History entry the list is drawn at once as it was left (rows, filters, scroll offset), from `sessionStorage`, up to 500 rows. Then the newest page is fetched and the list is brought up to date: visits made since, such as the one made by opening a row, go on top, and rows already listed take the title and "not found" state the server gives now. When the list was scrolled, the offset is moved by the height of what was added, so the row the person was at stays where it was. If the newest page no longer reaches the rows that were kept (more than 50 visits since), the list starts again from that page. If the request fails the list stays as it was left, without a message.
- While rows continue below the fold, the bottom edge of the list fades into the page background. The fade takes no clicks.
- Switching the person reloads the list for that person from the top.
- Removing a visit, clearing a day and clearing everything: see "Deleting history".

### Publish

- The browser checks only what is plain to see while typing: a space or a missing dot in the address, an address already in the list of sites, an empty title, empty HTML. The Publish button is offered only then.
- The server is the authority. The web app does not re-implement the address rules, the title rules or the size limit. A refusal is mapped to the field it belongs under: `address_taken` and `invalid_address` under the address, `empty_page` and `payload_too_large` under the HTML, `no_such_person` under the name, each `validation_failed` detail under its field. Anything else, and a server that cannot be reached, is shown above the button. The same is said in an error toast. Nothing typed is cleared.
- An address the server said was taken is remembered for the rest of the visit to the form, so the note and the button agree with the server.
- "Publishing as" defaults to whoever is browsing and follows them until a name is picked. Picking a name does not change who is browsing.
- The preview is `SandboxedPage`, the same containment as a published page, fed the draft as typed and redrawn a quarter of a second after typing stops. Links in it are cancelled and lead nowhere. It shows the raw draft: the server's sanitiser removes more (images, forms), so those can show in the preview as inert boxes and be gone once published.
- After publishing, the author is taken to the new page with `via: "typed"`.
- The same form edits a page that exists: see "Editing and deleting a page".
- The page a new draft starts with sets its own type (18 pixels, line height 1.6) so the preview reads comfortably. It is the sample author's CSS, like its colours.
- The editor is a plain `<textarea>` with a line number gutter. Left out: syntax colouring, saving a draft between visits.

### Nowhere, right hand side

- The word is the first label of the address. Up to three results of `GET /search?q=<word>` are shown; opening one is `via: "search"` with the word as the query.
- When no page mentions the word there is no right hand side at all, no divider and no empty half: the statement and its actions are one centred column on the leaf, ending with one line that says no page mentions the word.
- The leaf grows with this column and the area scrolls, where part 1 had a fixed height.

### Toasts

- One provider in the root layout, one `useToast()` hook, no library. Toasts sit at the bottom right with a margin from the corner, clear of the link readout at the bottom left and of the last lines of the trail panel.
- A toast is made to be noticed: 380 pixels wide, 15 pixel medium text, ink background with paper text (the palette's darkest and lightest), an icon and a coloured left edge for its kind (a check for a change, a triangle for a failure, a dot for a note), a strong shadow and a thin bar that drains over its lifetime. The three edge colours are the only colours added to the palette: they are tints that read on ink.
- It leaves by itself after 5 seconds, a failure after 8. It waits while the pointer or keyboard focus is on it and then finishes the time it had left. It has a close button. At most three show, newest at the bottom; a fourth makes the oldest leave.
- Each toast is its own live region: `role="status"` (polite), or `role="alert"` for a failure.
- A toast may carry one action (a label and a callback) and tells its caller how it ended: the action was taken, its time ran out, or it was dismissed. History's Undo is built on that.
- A toast is shown when something changed or failed: page published, change saved, page deleted, a visit removed, a day or all history cleared, each of those refused (with the reason), now browsing as a name, publishing as a name, wandered to an address, history or search could not be loaded.
- A visit that cannot be recorded is said once, not once per page, until a visit is recorded again. The same for "the server did not answer".
- Typing, navigating and opening pages do not toast.

### Editing and deleting a page

- The author of a page can change its title and HTML and can delete it. "Edit page" and "Delete page" are at the right end of the strip and under "About this page". Everyone else sees neither and reads "Only <author> can edit or delete this page."
- The honest limit: there is no sign-in. "The author" is whoever is browsing as that person, and anyone can pick any name in "Browsing as". The check keeps people from changing a page by accident, not on purpose. The server checks the same thing (`personId` must be the author), so the rule is in one place even though it protects little.
- Editing is the publish screen at `/publish?edit=<address>`: the same form and the same sandboxed preview. The page is fetched in the browser so the form starts from what is published now. The address and the author are locked: an address is the identity of a page. Someone who is not the author gets a line saying so and a way back to the page, not the form. There is no guard against leaving with unsaved edits.
- Deleting asks first, in a native `<dialog>` opened as a modal: the browser traps focus, Escape cancels and focus returns to the button. After the delete the same route is asked for again (`router.refresh()`), so the Nowhere screen appears in place: no navigation, no new stop, no new visit. The stop on the trail stays and now reads as not found.
- No stale copies. Pages are never cached on the server. For the copies the browser keeps for Back and Forward, the tab counts its own publishes, saves and deletes (`lib/content-stamp.ts`); each screen notes the count with its history entry, and a return to an entry drawn at an older count asks the server again. Limit: a change made in another tab or by another person is seen on the next fresh load, not on Back.
- Visits to a deleted page are kept. History shows them as not found, as it does for any address with nothing at it.

### Deleting history

- A row has a Remove button, shown when the row is pointed at or the button has focus, and always where there is no hover. The row closes up and is gone at once.
- The server cannot undo a delete, so Undo is done by waiting: the `DELETE` is held back for as long as the "Removed from history" toast is up (5 seconds, longer while it is pointed at). Undo cancels the request and puts the row back. When the toast ends any other way the request is sent. Leaving History, switching person or closing the tab sends what is waiting at once (`keepalive`), and the Undo goes with it. If the server refuses, the row comes back with an error toast.
- There is one "Clear history" button, as in a browser. It asks twice: first how far back to delete (the last hour, the last 24 hours, the last 7 days, or all history), then a second box that names the exact moment the range starts from and asks again. The moment is fixed when the first box is answered, so what is confirmed is what is deleted. A time range is sent as `since`, an instant, so the person's time zone does not matter. A per day "Clear day" button was built and then removed in favour of this.
- "Clear all history" is one `DELETE /visits?personId=`. Both ask first with the same dialog, naming the person and the count, and say the count again in a toast. Rows leave the list only when the server said they went.
- Home's "Pick up where you left off" is fetched on every arrival at Home, so it reflects removals without more work.

### Motion

- One small vocabulary in `globals.css`: three durations (`--motion-fast` 120 ms, `--motion-base` 180 ms, `--motion-slow` 240 ms) and one ease-out curve (`--motion-ease`), used through a handful of classes (`m-colors`, `m-press`, `m-underline`, `m-rise`, `m-fade`, `m-drop`, `m-page`, `m-panel`, `m-here`, `m-tick`, `m-draw`). CSS only, no library.
- Reduced motion: every transition and animation is declared inside `@media (prefers-reduced-motion: no-preference)`. With `reduce` nothing moves: states change at once, the toast's drain bar is not drawn, and a removed history row is taken out without closing up.
- Motion says what changed and never makes anyone wait: nothing is longer than 250 ms, a new screen fades in by opacity only (150 ms), and nothing the person is reading is moved. The one layout change that is animated is the trail panel opening and closing, which the person asked for by pressing Trail.
- Nothing of ours animates inside an author's page. The sandboxed frame is the author's.
- What moves: the trail panel slides in from the right while the content reflows; the suggestion list drops in and its highlight fades between rows; toolbar controls fade their background and press down a pixel, Back, Forward and Home lean a pixel or two; a new screen fades in; "you are here" fades onto its stop and the dropped box fades in when a drop happens; the strip's trail counter ticks; Home's columns and rows and Search's results arrive 30 ms apart, done within 300 ms; title underlines fade in on hover; the address check mark and a toast's check are drawn in; toasts slide in and out; the dialog rises.
- Left out: a marker that glides between stops (each screen draws its own panel, so there is no one element to move; it cross-fades), and focus rings that fade in (an always present transparent outline shows in forced colours mode).

### End to end tests

- Playwright drives a real Chromium against the web dev server and a real API, on ports 3100 and 3101 and the database `smallweb_e2e`, so a run cannot touch a development server or the development data. Not `next build`: the dev server is what the suite starts.
- The global setup drops and seeds the database, the teardown drops it. The API's own driver is used for the drop; the web app has no database dependency.
- What they prove: the trail (counter, panel, Back and Forward states) through a walk, a branch and a reload; scroll restore inside the frame; the search snapshot; Nowhere as a stop and in History; the recorded `via`, `from` and `query` of every kind of arrival, read from the request the app sends; history paging; publishing a hostile page and its containment; the frame's sandbox and policy; agreement with the real Back button; one visit per arrival and none for a reload.
- What they do not prove: other browsers (the Navigation API fallback has unit tests only), the production build, behaviour when the API is down, and screen reader output.

### More differences from the B design, on purpose

- The suggestion list has no address row for plain words: the browser must not guess a top level name. The design shows "Go to the address tide.zz" for the plain word "tide"; `.zz` is one invented ending among any number, and a row that adds it would send people to an address they never typed (see "The one field").
- One field in the toolbar where the design has an address field and a search field (see "The one field").
- Search and History rows are a plain aligned layout with no dotted leaders. The Search header reads "Search of all pages".
- History's left column lists each loaded day, not "Earlier", and the header says how many visits are loaded.
- The publish form uses the system's own select for "Publishing as".
- A page with no background of its own is drawn on white, like in any browser. Part 1 wrote `bg-white` on the frame but the palette had no white, so it showed the paper colour.

### Knowingly left out in part 2

- "Pick up where you left off" and History appear after hydration, because who is browsing is only known in the browser.
- The History filter is not sent to the server and does not survive a reload.
- No retry button on a failed search or a failed first page of history: reload.
- Toasts are not kept across a full page load.
