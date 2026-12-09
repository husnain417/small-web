import { RouteLoading } from "@/components/frame/RouteLoading";
import { HistoryLoading } from "@/components/history/HistoryScreen";

/** Shown inside the frame while History is on its way. */
export default function Loading() {
  return (
    <RouteLoading>
      <HistoryLoading />
    </RouteLoading>
  );
}
