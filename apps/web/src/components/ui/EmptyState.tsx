import Link from "next/link";
import type { ReactNode } from "react";
import { textLink } from "@/components/frame/styles";

/** What an empty or failed region offers to do next: a link to one of our pages, or a button. */
export type StateAction = { label: string; href: string } | { label: string; onClick(): void };

function Action({ action }: { action: StateAction }) {
  return "href" in action ? (
    <Link href={action.href} prefetch={false} className={textLink}>
      {action.label}
    </Link>
  ) : (
    <button type="button" onClick={action.onClick} className={textLink}>
      {action.label}
    </button>
  );
}

/**
 * Nothing to show, said plainly: a short serif title, one line of help and an
 * optional action. `size="line"` is the one line form for a column or a panel.
 * Plain text, so a screen reader reads it as it reads the page.
 */
export function EmptyState({
  title,
  help,
  action,
  size = "block",
  alert = false,
  className = "",
}: {
  /** May hold author text or what was typed: printed as text only. */
  title: ReactNode;
  help?: ReactNode;
  action?: StateAction;
  size?: "block" | "line";
  /** True for a failure: announced at once. */
  alert?: boolean;
  className?: string;
}) {
  if (size === "line") {
    return (
      <p role={alert ? "alert" : undefined} className={`border-t border-hairline pt-3 text-[12.5px] leading-[18px] text-muted ${className}`}>
        {title}
        {help && <> {help}</>}
        {action && (
          <>
            {" "}
            <Action action={action} />
          </>
        )}
      </p>
    );
  }
  return (
    <div role={alert ? "alert" : undefined} className={`border-b border-hairline py-5 ${className}`}>
      <p className="font-serif text-[21px] leading-7 font-medium break-words text-ink">{title}</p>
      {help && <p className="mt-1 text-[14px] leading-[21px] text-muted">{help}</p>}
      {action && (
        <p className="mt-2.5 text-[14px] leading-[21px] font-semibold">
          <Action action={action} />
        </p>
      )}
    </div>
  );
}

/** A fetch that failed, in place of the content: what could not be done, and "Try again". */
export function ErrorState({
  title,
  help,
  onRetry,
  size,
  className,
}: {
  title: ReactNode;
  help?: ReactNode;
  onRetry(): void;
  size?: "block" | "line";
  className?: string;
}) {
  return (
    <EmptyState alert title={title} help={help} action={{ label: "Try again", onClick: onRetry }} size={size} className={className} />
  );
}
