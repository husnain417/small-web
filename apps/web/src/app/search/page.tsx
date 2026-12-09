import type { Metadata } from "next";
import { Placeholder } from "@/components/frame/Placeholder";
import { Screen } from "@/components/frame/Screen";

export const metadata: Metadata = { title: "Search" };

export default async function SearchPage(props: PageProps<"/search">) {
  const { q } = await props.searchParams;
  const query = (Array.isArray(q) ? q[0] : q)?.trim() ?? "";
  return (
    <Screen
      stop={{ kind: "search", query, title: "Search" }}
      facts={["set by the browser", "every word of every page, titles included"]}
    >
      <Placeholder name="Search" note={query ? `Results for ${query} appear here.` : "Type some words above."} />
    </Screen>
  );
}
