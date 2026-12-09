import type { Metadata } from "next";
import { Screen } from "@/components/frame/Screen";
import { SearchScreen } from "@/components/search/SearchScreen";

function queryOf(q: string | string[] | undefined): string {
  return (Array.isArray(q) ? q[0] : q)?.trim() ?? "";
}

export async function generateMetadata(props: PageProps<"/search">): Promise<Metadata> {
  const query = queryOf((await props.searchParams).q);
  return { title: query === "" ? "Search" : `Search: ${query}` };
}

export default async function SearchPage(props: PageProps<"/search">) {
  const query = queryOf((await props.searchParams).q);
  return (
    <Screen
      stop={{ kind: "search", query, title: "Search" }}
      facts={["set by the browser", "every word of every page, titles included"]}
    >
      {/* Keyed by the words searched: another search is another screen. */}
      <SearchScreen key={query} query={query} />
    </Screen>
  );
}
