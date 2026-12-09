import type { Metadata } from "next";
import { Placeholder } from "@/components/frame/Placeholder";
import { Screen } from "@/components/frame/Screen";

export const metadata: Metadata = { title: "Publish" };

/** PART 2: `?address=` (sent by Nowhere) prefills the address field. */
export default function PublishPage() {
  return (
    <Screen
      stop={{ kind: "publish", title: "Publish" }}
      facts={["set by the browser", "one page, one address, signed with a name"]}
    >
      <Placeholder name="A new page" note="The publishing form appears here." />
    </Screen>
  );
}
