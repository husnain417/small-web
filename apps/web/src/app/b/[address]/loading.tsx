import { PageSkeleton, RouteLoading } from "@/components/frame/RouteLoading";

/** Shown inside the frame while the address is looked up. */
export default function Loading() {
  return (
    <RouteLoading>
      <PageSkeleton />
    </RouteLoading>
  );
}
