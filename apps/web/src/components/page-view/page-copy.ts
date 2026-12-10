/**
 * The page at an address as the browser shows it: everything the address
 * screen needs to draw, as plain data. It is what the server sends for a fresh
 * arrival and what is kept with the trail stop, so that a return by Back or
 * Forward draws the page that was left and not the page as it is now.
 */
import {
  getSites,
  lookupSite,
  searchSites,
  type SearchResult,
  type Site,
  type SiteLookup,
  type SiteSummary,
} from "@/lib/api";

export type PageCopy =
  | {
      found: true;
      /** The normalised address. */
      address: string;
      /** Title, sanitised HTML, author and dates. The HTML is untrusted: only SandboxedPage may draw it. */
      site: Site;
      /** The author's other pages, or null when the list could not be fetched. */
      moreByAuthor: SiteSummary[] | null;
    }
  | {
      found: false;
      /** The normalised address with nothing at it, or what was typed when it cannot be normalised. */
      address: string;
      /** The first label of the address, offered as a search. Empty when it has no letters or digits. */
      word: string;
      /** What Search finds for the word, or null when Search could not be asked. */
      mentions: SearchResult[] | null;
      /** Author name by address, for the mentions. */
      authors: Record<string, string>;
    };

/** What has happened at an address since a copy of it was kept. */
export type Change = "same" | "changed" | "deleted" | "published";

/** Compares a kept copy with what the server says is there now. */
export function changeSince(kept: PageCopy, latest: SiteLookup): Change {
  if (!kept.found) return latest.found ? "published" : "same";
  if (!latest.found) return "deleted";
  const was = kept.site;
  const now = latest.site;
  const same =
    (was.updatedAt ?? null) === (now.updatedAt ?? null) &&
    was.publishedAt === now.publishedAt &&
    was.title === now.title &&
    was.html === now.html &&
    was.author.id === now.author.id;
  return same ? "same" : "changed";
}

/** The strip's words for a change, or null when there is nothing to say. */
export function changeNotice(change: Change): string | null {
  switch (change) {
    case "changed":
      return "As you left it. This page has changed since.";
    case "deleted":
      return "As you left it. This page has been deleted since.";
    case "published":
      return "As you left it. A page has been published here since.";
    case "same":
      return null;
  }
}

/** The word of an address that Nowhere offers as a search: its first label, when that has a letter or a digit. */
export function wordOf(address: string): string {
  const first = address.split(".")[0];
  return /[\p{L}\p{N}]/u.test(first) ? first : "";
}

/** Every site, or null when the list could not be fetched: the page still shows without it. */
async function allSites(): Promise<SiteSummary[] | null> {
  try {
    return await getSites();
  } catch {
    return null;
  }
}

/**
 * Asks the API what is at an address, as typed, and gathers what the screen
 * shows beside it. Runs on the server for a fresh arrival and in the browser
 * for "Show latest". Only the lookup itself may fail: the rest degrades.
 */
export async function loadPageCopy(
  typed: string,
  lookup: (typed: string) => Promise<SiteLookup> = lookupSite,
): Promise<PageCopy> {
  const found = await lookup(typed);
  const address = found.address === "" ? typed : found.address;

  if (found.found) {
    const { site } = found;
    const sites = await allSites();
    return {
      found: true,
      address,
      site,
      moreByAuthor:
        sites === null
          ? null
          : sites.filter((other) => other.author.id === site.author.id && other.address !== site.address),
    };
  }

  const word = wordOf(address);
  let mentions: SearchResult[] | null = null;
  if (word !== "") {
    try {
      mentions = (await searchSites(word)).results;
    } catch {
      mentions = null;
    }
  }
  // Search results carry no author, so the names come from the list of sites.
  const authors =
    mentions && mentions.length > 0
      ? Object.fromEntries(((await allSites()) ?? []).map((site) => [site.address, site.author.name]))
      : {};
  return { found: false, address, word, mentions, authors };
}
