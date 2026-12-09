import type { Metadata } from "next";
import { Screen } from "@/components/frame/Screen";
import { PublishForm } from "@/components/publish/PublishForm";
import { getSites } from "@/lib/api";

export const metadata: Metadata = { title: "Publish" };

/** `?address=` (sent by Nowhere) prefills the address field. */
export default async function PublishPage(props: PageProps<"/publish">) {
  const { address } = await props.searchParams;
  const sites = await getSites();
  return (
    <Screen
      stop={{ kind: "publish", title: "Publish" }}
      facts={["set by the browser", "one page, one address, signed with a name"]}
    >
      <PublishForm sites={sites} initialAddress={(Array.isArray(address) ? address[0] : address) ?? ""} />
    </Screen>
  );
}
