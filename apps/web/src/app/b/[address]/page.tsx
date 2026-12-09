import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { cache } from "react";
import { Screen } from "@/components/frame/Screen";
import { AboutThisPage } from "@/components/page-view/AboutThisPage";
import { Nowhere } from "@/components/page-view/Nowhere";
import { NowhereMentions } from "@/components/page-view/NowhereMentions";
import { PageActions } from "@/components/page-view/PageActions";
import { PageView } from "@/components/page-view/PageView";
import { getSites, lookupSite, searchSites, type SearchResult, type SiteSummary } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { decodeSegment, pagePath } from "@/lib/trail/model";

/** One lookup per request, shared by the metadata and the page. */
const lookup = cache(lookupSite);

export async function generateMetadata(props: PageProps<"/b/[address]">): Promise<Metadata> {
  const typed = decodeSegment((await props.params).address);
  try {
    const found = await lookup(typed);
    return { title: found.found ? `${found.site.title} (${found.address})` : `Nothing at ${found.address}` };
  } catch {
    return { title: typed };
  }
}

/** Every site, or none when the list could not be fetched: the page still shows without it. */
async function allSites(): Promise<SiteSummary[]> {
  try {
    return await getSites();
  } catch {
    return [];
  }
}

/** The author's other pages, or null when the list could not be fetched. */
async function moreBy(site: SiteSummary): Promise<SiteSummary[] | null> {
  let sites: SiteSummary[];
  try {
    sites = await getSites();
  } catch {
    return null;
  }
  return sites.filter((other) => other.author.id === site.author.id && other.address !== site.address);
}

/** What Search finds for a word, or null when Search could not be asked. */
async function mentionsOf(word: string): Promise<SearchResult[] | null> {
  if (word === "") return null;
  try {
    return (await searchSites(word)).results;
  } catch {
    return null;
  }
}

/**
 * `/b/<what was typed>`. The API decides what the address is: it normalises
 * what was typed and says whether anything is there. The web app never
 * normalises an address itself.
 */
export default async function AddressPage(props: PageProps<"/b/[address]">) {
  const typed = decodeSegment((await props.params).address);
  const found = await lookup(typed);

  // One address, one URL. A redirect replaces the entry, so the trail gains no extra stop.
  if (found.address !== "" && found.address !== typed) redirect(pagePath(found.address));
  const address = found.address === "" ? typed : found.address;

  if (found.found) {
    const { site } = found;
    return (
      <Screen
        stop={{ kind: "page", address, title: site.title, author: site.author.name }}
        facts={[`by ${site.author.name}`, `published ${formatDate(site.publishedAt)}`]}
        panel={<AboutThisPage site={site} moreByAuthor={await moreBy(site)} />}
        actions={<PageActions site={{ address, author: site.author }} place="strip" />}
      >
        <PageView address={address} title={site.title} html={site.html} />
      </Screen>
    );
  }

  const word = /[\p{L}\p{N}]/u.test(address.split(".")[0]) ? address.split(".")[0] : "";
  const results = await mentionsOf(word);
  // Search results carry no author, so the names come from the list of sites.
  const authors =
    results && results.length > 0
      ? Object.fromEntries((await allSites()).map((site) => [site.address, site.author.name]))
      : {};
  return (
    <Screen
      stop={{ kind: "nowhere", address, title: address }}
      name="No such page"
      facts={["set by the browser", "no author, no publish date"]}
      panel={
        <p className="mt-2.5 border-t border-hairline pt-2.5 text-[12.5px] leading-[18px] text-muted">
          A dead end is still a stop. It stays on the trail and in History, marked as not found.
        </p>
      }
    >
      <Nowhere
        address={address}
        word={word}
        mentionCount={results === null ? null : results.length}
        mentions={
          results !== null && results.length > 0 ? <NowhereMentions word={word} results={results} authors={authors} /> : null
        }
      />
    </Screen>
  );
}
