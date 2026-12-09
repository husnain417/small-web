import { Icon } from "@/components/frame/Icon";

/**
 * "This link goes to seals.zz". Drawn by us, over the bottom left of the page
 * area and outside the page's frame. `href` is the raw text the author wrote in
 * the link, shown as text.
 */
export function LinkReadout({ href }: { href: string | null }) {
  if (href === null || href.trim() === "") return null;
  return (
    <div
      role="status"
      className="pointer-events-none absolute bottom-0 left-0 flex h-[26px] max-w-[80%] items-center gap-2 rounded-tr-md border-t border-r border-rule bg-bar pr-3 pl-2.5 text-[12.5px] whitespace-nowrap text-muted"
    >
      <Icon name="link" size={13} />
      This link goes to
      <span className="truncate font-mono font-medium text-ink">{href.trim()}</span>
    </div>
  );
}
