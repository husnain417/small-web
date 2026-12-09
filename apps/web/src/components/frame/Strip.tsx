import type { ReactNode } from "react";
import { label } from "./styles";

function Divider() {
  return <span aria-hidden="true" className="h-3 w-px flex-none bg-field" />;
}

/**
 * The strip under the toolbar. It is ours and sits outside the page's frame, so
 * no page can draw on it: it is where a reader checks whose words they are
 * reading. `title` may be author text and is only ever printed as text.
 */
export function Strip({
  authored,
  title,
  facts,
  arrival,
  position,
}: {
  /** True for an author's page, false for the browser's own pages. */
  authored: boolean;
  title: string;
  /** Two short facts: who set the page, then one more thing about it. */
  facts: [ReactNode, ReactNode?];
  /** How the person arrived, when known. */
  arrival?: ReactNode;
  /** "trail 3 of 3", or empty before the trail is known. */
  position?: string;
}) {
  return (
    <div className="relative z-10 flex h-8 flex-none items-center gap-2.5 border-b border-rule bg-strip px-5 text-[13px] whitespace-nowrap text-muted shadow-strip">
      <span
        aria-hidden="true"
        className={`h-[9px] w-[9px] flex-none rounded-full ${
          authored ? "bg-muted" : "border-[1.5px] border-muted"
        }`}
      />
      <span className="max-w-[380px] truncate font-serif text-[15px] font-medium text-ink">
        {title}
      </span>
      <span>{facts[0]}</span>
      {facts[1] !== undefined && (
        <>
          <Divider />
          <span className="tabular-nums">{facts[1]}</span>
        </>
      )}
      <span className="ml-auto flex items-center gap-2.5">
        {arrival && (
          <>
            <span className="flex items-center gap-1.5">{arrival}</span>
            <Divider />
          </>
        )}
        {position && (
          <>
            <span className="tabular-nums">{position}</span>
            <Divider />
          </>
        )}
        <span className={label}>
          {authored ? "Author’s page, sandboxed" : "Not an author’s page"}
        </span>
      </span>
    </div>
  );
}
