import type { Person, SiteSummary } from "@/lib/api";
import { countOf, numberWord } from "@/lib/format";

/** "Ten one-page sites, written by four people.", from what is really published. */
export function describeWeb(sites: SiteSummary[]): string {
  if (sites.length === 0) return "No pages yet. The first one could be yours.";
  const authors = new Set(sites.map((site) => site.author.id)).size;
  const pages = `${numberWord(sites.length)} one-page ${sites.length === 1 ? "site" : "sites"}`;
  return `${pages}, written by ${numberWord(authors).toLowerCase()} ${authors === 1 ? "person" : "people"}.`;
}

export interface Writer {
  person: Person;
  /** Their addresses, newest first. Empty for someone with a name and no page. */
  addresses: string[];
  count: string;
}

/** Everyone with their pages: most pages first, then by name. People without a page come last. */
export function writers(people: Person[], sites: SiteSummary[]): Writer[] {
  return people
    .map((person) => {
      const addresses = sites.filter((site) => site.author.id === person.id).map((site) => site.address);
      return { person, addresses, count: addresses.length === 0 ? "nothing yet" : countOf(addresses.length, "page") };
    })
    .sort((a, b) => b.addresses.length - a.addresses.length || a.person.name.localeCompare(b.person.name));
}
