import type { Metadata } from "next";
import { Screen } from "@/components/frame/Screen";
import { HistoryScreen } from "@/components/history/HistoryScreen";
import { HistoryFact } from "./HistoryFact";

export const metadata: Metadata = { title: "History" };

export default function HistoryPage() {
  return (
    <Screen
      stop={{ kind: "history", title: "History" }}
      facts={["set by the browser", <HistoryFact key="whose" />]}
    >
      <HistoryScreen />
    </Screen>
  );
}
