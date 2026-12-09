import { RouteLoading } from "@/components/frame/RouteLoading";
import { PublishLoading } from "@/components/publish/PublishForm";

/** Shown inside the frame while Publish is on its way. */
export default function Loading() {
  return (
    <RouteLoading>
      <PublishLoading />
    </RouteLoading>
  );
}
