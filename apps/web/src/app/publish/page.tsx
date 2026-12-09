import type { Metadata } from "next";
import { Screen } from "@/components/frame/Screen";
import { EditPage } from "@/components/publish/EditPage";
import { PublishForm } from "@/components/publish/PublishForm";
import { getSites } from "@/lib/api";

export const metadata: Metadata = { title: "Publish" };

const first = (value: string | string[] | undefined): string => (Array.isArray(value) ? value[0] : value) ?? "";

/**
 * `?address=` (sent by Nowhere) prefills the address field. `?edit=<address>`
 * opens the same form on a page that exists, for its author to change.
 */
export default async function PublishPage(props: PageProps<"/publish">) {
  const params = await props.searchParams;
  const edit = first(params.edit).trim();
  const sites = await getSites();
  if (edit !== "") {
    return (
      <Screen
        stop={{ kind: "publish", title: `Edit ${edit}` }}
        facts={["set by the browser", "the title and the page can change, the address cannot"]}
      >
        <EditPage address={edit} sites={sites} />
      </Screen>
    );
  }
  return (
    <Screen
      stop={{ kind: "publish", title: "Publish" }}
      facts={["set by the browser", "one page, one address, signed with a name"]}
    >
      <PublishForm sites={sites} initialAddress={first(params.address)} />
    </Screen>
  );
}
