import type { ReactNode } from "react";

/**
 * A placeholder bar for something on its way. Give it the height and width of
 * what replaces it (`h-[22px] w-2/3`), so the page does not jump when the
 * content arrives. The shimmer is off under `prefers-reduced-motion`.
 */
export function Skeleton({ className = "" }: { className?: string }) {
  return <span aria-hidden="true" className={`skeleton block rounded-[3px] motion-safe:animate-shimmer ${className}`} />;
}

/** A few bars of running text: the last one is short, like the end of a paragraph. */
export function SkeletonLines({ count = 3, className = "h-3.5" }: { count?: number; className?: string }) {
  return (
    <span aria-hidden="true" className="flex flex-col gap-2.5">
      {Array.from({ length: count }, (_, at) => (
        <Skeleton key={at} className={`${className} ${at === count - 1 ? "w-3/5" : at % 2 === 0 ? "w-full" : "w-11/12"}`} />
      ))}
    </span>
  );
}

/**
 * A region that is loading: `aria-busy`, a "Loading" label only a screen
 * reader gets, and the skeletons inside. It stays invisible for the first
 * 150 ms (`late`, the default), so an answer that comes at once never flashes
 * a skeleton. Every use must end in content, an empty state or an error.
 */
export function Loading({
  label = "Loading",
  late = true,
  className = "",
  children,
}: {
  label?: string;
  late?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div aria-busy="true" className={`${late ? "animate-appear" : ""} ${className}`}>
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}
