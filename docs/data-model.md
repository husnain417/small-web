# Data model

MongoDB, three collections. Schemas live in `apps/api/src/<feature>/<name>.schema.ts`.

## sites

One page of HTML published at an address. Its author can replace the title and HTML or delete it; the address never changes.

| Field | Type | Why |
| --- | --- | --- |
| `address` | string | Where the page lives, for example `tidepool.zz`. Always stored normalised (see `common/address.ts`). |
| `title` | string | Shown in results and history. Searched with weight 5. |
| `html` | string | The page itself, sanitised when published and again on every update. Embedded because a site is exactly one page. |
| `text` | string | Plain text taken from `html` whenever it is stored. Exists only so search does not match tag names or CSS. |
| `authorId` | ObjectId, ref `people` | Who published it. |
| `publishedAt` | Date | When it was published. Never changes. |
| `updatedAt` | Date, optional | When the author last replaced the title and HTML. Absent until the first update; the API returns `null` then. |

Indexes:

- `{ address: 1 }` unique. One site per address, and the lookup used for every page load.
- `{ title: 'text', text: 'text' }` with weights `{ title: 5, text: 1 }`. Backs `$text` search; a title match ranks above a body match.

## people

| Field | Type | Why |
| --- | --- | --- |
| `name` | string | The only thing known about a person. There is no sign in. |

Indexes:

- `{ name: 1 }` unique. Names identify people.

"Author" is not stored. An author is a person with at least one site.

## visits

Person X arrived at address Y at time T.

| Field | Type | Why |
| --- | --- | --- |
| `personId` | ObjectId, ref `people` | Who browsed. |
| `address` | string | The normalised address they arrived at. A string, not a site reference, so a visit to an address that never existed can be recorded. |
| `at` | Date | When they arrived. |
| `via` | `typed`, `link`, `search`, `history` or `back_forward` | How they arrived. The list is exported as `VISIT_VIA` from `visits/visit.schema.ts`. |
| `from` | string, optional | The normalised address of the page they were on before: the page that had the link, or the page they went back or forward from. History shows it as "from saltmarsh.zz". A string like `address`, so it need not exist. Absent when it was not sent. |
| `query` | string, optional | The words they searched, trimmed and otherwise as typed. History shows it as "searched tide". Only ever present when `via` is `search`. Plain data, never run as a search or parsed. |

Indexes:

- `{ personId: 1, at: -1, _id: -1 }`. One person's history, newest first, with `_id` as a tie break so paging is stable.

## Not indexed

`sites.authorId`, `visits.address`, `visits.from` and `visits.query` have no index. Nothing built so far queries by them, and the data is small. Add one when an endpoint needs it.
