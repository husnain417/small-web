import { RouteLoading } from "@/components/frame/RouteLoading";
import { SearchLoading } from "@/components/search/SearchScreen";

/** Shown inside the frame while Search is on its way. */
export default function Loading() {
  return (
    <RouteLoading>
      <SearchLoading />
    </RouteLoading>
  );
}
