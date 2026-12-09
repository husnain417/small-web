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
