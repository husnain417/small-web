import { RouteLoading } from "@/components/frame/RouteLoading";
import { HomeLoading } from "@/components/home/Home";

/** Shown inside the frame while Home is on its way. */
export default function Loading() {
  return (
    <RouteLoading>
      <HomeLoading />
    </RouteLoading>
  );
}
