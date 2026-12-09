import type { Metadata } from "next";
import { Placeholder } from "@/components/frame/Placeholder";
import { Screen } from "@/components/frame/Screen";
import { HistoryFact } from "./HistoryFact";

export const metadata: Metadata = { title: "History" };

export default function HistoryPage() {
  return (
    <Screen
      stop={{ kind: "history", title: "History" }}
      facts={["set by the browser", <HistoryFact key="whose" />]}
    >
      <Placeholder name="History" note="Every page opened, newest first, appears here." />
    </Screen>
  );
}
