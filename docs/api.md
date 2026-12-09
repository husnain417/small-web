# API

JSON over HTTP on `http://localhost:3001`. No sign in. Ids are 24 character hex strings named `id`. Times are ISO 8601 strings in UTC. Request bodies are JSON (`Content-Type: application/json`), 1 MB at most.

## Errors

Every error has the same shape:

```json
{ "statusCode": 400, "code": "validation_failed", "message": "The request is not valid.", "details": ["title: must have at least one visible character"] }
```

- `statusCode`: the HTTP status.
- `code`: stable, safe to branch on.
- `message`: for people. May change.
- `details`: only with `validation_failed`. One line per problem, `field: what is wrong`.
- `address`: only with `no_such_address`. The normalised address.

| Status | Code | When |
| --- | --- | --- |
| 400 | `validation_failed` | A field is missing, the wrong type or out of range. Includes a malformed id, and a query parameter the endpoint does not know. |
| 400 | `invalid_address` | Publishing to an address with the wrong shape. |
| 400 | `empty_page` | Publishing HTML that has nothing left after sanitising. |
| 400 | `no_such_person` | `authorId` or `personId` is well formed but nobody has it. |
| 400 | `invalid_cursor` | The `cursor` did not come from this API. |
| 400 | `bad_request` | The body is not valid JSON, is not sent as `Content-Type: application/json` (forms and plain text are refused on `POST`), or the URL cannot be decoded. |
| 415 | `bad_request` | The JSON body uses a charset or content encoding the server does not know. |
| 404 | `no_such_address` | Nothing is published at the address, or it is malformed. |
| 404 | `not_found` | No such route. |
| 409 | `address_taken` | Publishing to an address that already has a site. |
| 413 | `payload_too_large` | The body is over 1 MB. |
| 500 | `internal_error` | A bug. Bad input never causes it. |

Every `GET` endpoint refuses query parameters it does not list, with 400 `validation_failed`. `/search?Q=tide` is an error, not an empty result.

## GET /people

Everyone, sorted by name without regard to case. `siteCount` above zero means the person is an author.

```
GET /people
200
[
  { "id": "5eed00010000000000000005", "name": "felix", "siteCount": 1 },
  { "id": "5eed00010000000000000003", "name": "ines", "siteCount": 2 }
]
```

## GET /sites

Every site without its HTML, newest first.

```
GET /sites
200
[
  {
    "address": "tidepool.zz",
    "title": "Tidepool Notes",
    "author": { "id": "5eed00010000000000000001", "name": "mara" },
    "publishedAt": "2026-02-02T09:00:00.000Z"
  }
]
```

## GET /sites/:address

One page. The address is normalised first (trimmed, lowercased, one leading scheme and trailing slashes dropped), so `/sites/HTTP%3A%2F%2FTidepool.ZZ%2F` finds `tidepool.zz`.

- 200: `{ address, title, html, author: { id, name }, publishedAt }`. `html` is already sanitised.
- 404 `no_such_address`: nothing is there, or the address is malformed.

```
GET /sites/tidepool.zz
200
{
  "address": "tidepool.zz",
  "title": "Tidepool Notes",
  "html": "<style>...</style><div class=\"page\">...</div>",
  "author": { "id": "5eed00010000000000000001", "name": "mara" },
  "publishedAt": "2026-02-02T09:00:00.000Z"
}

GET /sites/Nowhere.ZZ
404
{ "statusCode": 404, "code": "no_such_address", "message": "There is nothing at nowhere.zz.", "address": "nowhere.zz" }
```

## POST /sites

Publish a page. The server sets `publishedAt`.

| Field | Rule |
| --- | --- |
| `address` | String. Normalised, then it must be a valid address (see `decisions.md`), otherwise 400 `invalid_address`. Over 2048 characters as sent is `invalid_address` too. |
| `title` | String. Control characters are removed (tabs and line breaks become spaces) and it is trimmed. Then 1 to 200 characters, at least one of them visible. |
| `html` | String, not blank, 200 KB at most (UTF-8 bytes, before sanitising). Images, media, scripts and forms are removed. A page with no visible text is allowed. |
| `authorId` | Id of an existing person. |

- 201: the site, same shape as `GET /sites/:address`. `html` is the sanitised HTML that was stored.
- 400 `validation_failed`, `invalid_address`, `empty_page` or `no_such_person`.
- 409 `address_taken`.
- 413 `payload_too_large`.

```
POST /sites
{ "address": "Kelp.zz", "title": "Kelp", "html": "<p onclick=\"x()\">Hello</p>", "authorId": "5eed00010000000000000001" }
201
{
  "address": "kelp.zz",
  "title": "Kelp",
  "html": "<p>Hello</p>",
  "author": { "id": "5eed00010000000000000001", "name": "mara" },
  "publishedAt": "2026-12-09T12:00:00.000Z"
}
```

## GET /search?q=

Sites whose title or text contains any word of `q`, best match first, 20 at most. A title match counts five times a body match. Equal scores are ordered by address.

- `q`: 200 characters at most. Missing, blank or without any letter or digit gives 200 with no results.
- Only words are searched. An apostrophe inside a word and an underscore anywhere in it are part of the word (`o'clock`, `snake_case_name`, `_private`). Quotes, hyphens and other punctuation separate words and mean nothing else: there is no exact phrase and no way to exclude a word. Words are matched by their English stem (`walking` finds `walks`), and very common words (`the`, `and`) are ignored by the index.
- `query` is `q` trimmed.
- `snippet` is about 160 characters of the page text as a list of segments. Show the segments in order and highlight those with `match: true`. They are plain text, not HTML. The words MongoDB's English text index ignores (`the`, `of`, `don't` and about 170 more) are never marked; `can`, `will`, `just` and `now` are not on that list and are searched and marked like any word. When the words were found only in the title, the snippet is the start of the text with nothing marked.
- 400 `validation_failed` when `q` is too long or given twice.

```
GET /search?q=tide
200
{
  "query": "tide",
  "results": [
    {
      "address": "tidepool.zz",
      "title": "Tidepool Notes",
      "snippet": [
        { "text": "…the one either side of a low spring ", "match": false },
        { "text": "tide", "match": true },
        { "text": ", when the water is still…", "match": false }
      ],
      "score": 4.2
    }
  ]
}
```

## GET /suggest?q=&limit=

Suggestions while typing: sites that have `q`, exactly as typed, anywhere in their title, address or text. Unlike `/search` it finds parts of words (`ti` finds Tidepool Notes and a page that says "notification") and does not stem.

- `q`: trimmed, then 100 characters at most. Missing or blank gives 200 with no results and `total: 0`. Every character is plain text: `.*`, `(`, `\` and the rest have no special meaning. Case is ignored.
- `limit`: 1 to 10 in plain digits (`5`, not `1e1` or `+5`), 6 when left out.
- 200: `{ query, results, total }`. `query` is `q` trimmed. Each result is `{ address, title, author: { id, name }, matchedIn, snippet }`.
- Order, best first: the title starts with `q`; a word in the title starts with it; the address starts with it; the title contains it; the address contains it; only the text contains it. Equal ones are ordered by title, then address. A word starts after anything that is not a letter or a digit.
- `matchedIn` is `title`, `address` or `text`: the field of the first of those six that fits.
- `snippet` is about 120 characters of the page text as a list of `{ text, match }` segments, like `/search`: plain text, shown in order, with `match: true` on every occurrence of `q` in it. For `matchedIn: "text"` it is the text around the first occurrence. Otherwise it is the start of the text, where there may be nothing to mark. A page without text has an empty list.
- `total` is the number of sites that match, which can be more than `limit`. It is always the true count.
- At most 50 sites that match in the title or address are ranked (the first 50 by title, then address). With more than 50 of those, a better match further down that list can be missing from `results`; `total` still counts them all.
- 400 `validation_failed` when `q` is too long or given twice, `limit` is out of range or not plain digits, or there is any other parameter.

```
GET /suggest?q=tide&limit=2
200
{
  "query": "tide",
  "results": [
    {
      "address": "tidepool.zz",
      "title": "Tidepool Notes",
      "author": { "id": "5eed00010000000000000001", "name": "mara" },
      "matchedIn": "title",
      "snippet": [
        { "text": "Tide", "match": true },
        { "text": "pool Notes Twice a day the sea walks out and leaves its furniture behind. On the rocks below the cliff path there…", "match": false }
      ]
    },
    {
      "address": "saltmarsh.zz",
      "title": "A Year in the Salt Marsh",
      "author": { "id": "5eed00010000000000000001", "name": "mara" },
      "matchedIn": "text",
      "snippet": [
        { "text": "…boots and you need to know when the ", "match": false },
        { "text": "tide", "match": true },
        { "text": " turns, because the creeks fill from behind you. Spring. Redshank start…", "match": false }
      ]
    }
  ],
  "total": 5
}

GET /suggest?q=ti&foo=1
400
{ "statusCode": 400, "code": "validation_failed", "message": "The request is not valid.", "details": ["Unrecognized key: \"foo\""] }
```

## POST /visits

Record that a person arrived at an address. The server sets `at`.

| Field | Rule |
| --- | --- |
| `personId` | Id of an existing person. |
| `address` | String, 2048 characters at most as sent, and 1 to 253 once normalised. It does not have to exist or be a valid address. |
| `via` | `typed`, `link`, `search`, `history` or `back_forward`. |
| `from` | Optional, with any `via`. String: the address of the page the person was on when they followed the link or went back or forward. Same rule as `address`: 2048 characters at most as sent, 1 to 253 once normalised, and it does not have to exist. |
| `query` | Optional, only with `via: search`. String: the words searched. Trimmed, then 1 to 200 characters. Stored as typed apart from the trimming and never interpreted: show it as plain text. |

Leave `from` and `query` out when there is nothing to say. `null`, an empty string or a blank one is a 400, and so is a `query` sent with any `via` other than `search` (`details` is `["query: is only allowed when via is search"]`).

- 201: `{ id, personId, address, at, via, from, query }` with the normalised `address` and `from`. `from` and `query` are always there, `null` when they were not sent.
- 400 `validation_failed` or `no_such_person`.

```
POST /visits
{ "personId": "5eed00010000000000000001", "address": "Nowhere.zz", "via": "typed" }
201
{ "id": "6b194cc6236e5127900e7f74", "personId": "5eed00010000000000000001", "address": "nowhere.zz", "at": "2026-12-09T12:00:00.000Z", "via": "typed", "from": null, "query": null }

POST /visits
{ "personId": "5eed00010000000000000001", "address": "saltmarsh.zz", "via": "link", "from": "http://Tidepool.zz/" }
201
{ "id": "6b194cc6236e5127900e7f75", "personId": "5eed00010000000000000001", "address": "saltmarsh.zz", "at": "2026-12-09T12:00:05.000Z", "via": "link", "from": "tidepool.zz", "query": null }

POST /visits
{ "personId": "5eed00010000000000000001", "address": "tidepool.zz", "via": "search", "query": " low tide " }
201
{ "id": "6b194cc6236e5127900e7f76", "personId": "5eed00010000000000000001", "address": "tidepool.zz", "at": "2026-12-09T12:00:09.000Z", "via": "search", "from": null, "query": "low tide" }

POST /visits
{ "personId": "5eed00010000000000000001", "address": "tidepool.zz", "via": "typed", "query": "tide" }
400
{ "statusCode": 400, "code": "validation_failed", "message": "The request is not valid.", "details": ["query: is only allowed when via is search"] }
```

## GET /visits?personId=&cursor=&limit=

One person's history, newest first.

- `personId`: required.
- `limit`: 1 to 100 in plain digits (`5`, not `1e1` or `+5`), 50 when left out.
- `cursor`: leave out for the first page. For the next page send the `nextCursor` of the page before, unchanged. Treat it as opaque.
- 200: `{ items, nextCursor }`. `nextCursor` is `null` on the last page. Each item is `{ id, address, at, via, from, query, title, exists }`. `from` is the page the person came from and `query` the words they searched, as recorded by `POST /visits`; both keys are always there, `null` when nothing was recorded. `exists` says whether a site is at the address now, and `title` is its title or `null`.
- 400 `validation_failed`, `invalid_cursor` or `no_such_person`.

Visits recorded while you page do not move the pages you have not fetched yet. They show up when you start again from the first page.

```
GET /visits?personId=5eed00010000000000000001&limit=2
200
{
  "items": [
    { "id": "5eed0003000000000000000e", "address": "tidepool.zz", "at": "2026-03-14T09:58:00.000Z", "via": "back_forward", "from": "gone.zz", "query": null, "title": "Tidepool Notes", "exists": true },
    { "id": "5eed0003000000000000000d", "address": "gone.zz", "at": "2026-03-14T09:55:00.000Z", "via": "link", "from": "tidepool.zz", "query": null, "title": null, "exists": false }
  ],
  "nextCursor": "MTc3MzQ4MjEwMDAwMF81ZWVkMDAwMzAwMDAwMDAwMDAwMDAwMGQ"
}
```
