import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { cache } from "react";
import { AddressScreen } from "@/components/page-view/AddressScreen";
import { loadPageCopy } from "@/components/page-view/page-copy";
import { lookupSite } from "@/lib/api";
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

/**
 * `/b/<what was typed>`. The API decides what the address is: it normalises
 * what was typed and says whether anything is there. The web app never
 * normalises an address itself.
 *
 * This is the fresh arrival: it always shows what the server has now. A return
 * to the stop by Back or Forward is drawn from the copy kept with the stop
 * instead (`ReturnGate` in the layout).
 */
export default async function AddressPage(props: PageProps<"/b/[address]">) {
  const typed = decodeSegment((await props.params).address);
  const found = await lookup(typed);

  // One address, one URL. A redirect replaces the entry, so the trail gains no extra stop.
  if (found.address !== "" && found.address !== typed) redirect(pagePath(found.address));

  return <AddressScreen copy={await loadPageCopy(typed, lookup)} />;
}
