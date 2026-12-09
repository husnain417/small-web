"use client";

import { useRouter } from "next/navigation";
import { label, titleLink } from "@/components/frame/styles";
import { EmptyState, ErrorState } from "@/components/ui/EmptyState";
import type { SiteSummary } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { useGo } from "@/lib/trail";
import { PageActions } from "./PageActions";

function Row({ term, children }: { term: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-3 border-b border-hairline py-[7px]">
      <dt className="flex-none text-muted">{term}</dt>
      <dd className="min-w-0 truncate">{children}</dd>
    </div>
  );
}

/**
 * The trail panel's account of the page on screen: who wrote it, when, where it
 * lives and what else they wrote. All of it comes from the API, not from the
 * page, and is printed as text.
 */
export function AboutThisPage({ site, moreByAuthor }: { site: SiteSummary & { updatedAt?: string | null }; moreByAuthor: SiteSummary[] | null }) {
  const go = useGo();
  const router = useRouter();
  return (
    <>
      <h2 className={`${label} mt-[26px] border-b border-ink pb-1.5 text-muted`}>About this page</h2>
      <dl className="text-[13px] leading-[18px]">
        <Row term="Written by">
          <span className="font-semibold">{site.author.name}</span>
        </Row>
        <Row term="Published">
          <span className="tabular-nums">{formatDate(site.publishedAt)}</span>
        </Row>
        {site.updatedAt && (
          <Row term="Changed">
            <span className="tabular-nums">{formatDate(site.updatedAt)}</span>
          </Row>
        )}
        <Row term="Address">
          <span className="font-mono text-[12.5px]">{site.address}</span>
        </Row>
      </dl>
      <PageActions site={site} place="panel" />
      <div className="mt-3.5 text-[13px] leading-[18px] text-muted">More by {site.author.name}</div>
      {moreByAuthor === null ? (
        <ErrorState
          size="line"
          className="mt-1.5"
          title="The other pages could not be listed."
          // The list comes with the page from the server, so the page is asked for again.
          onRetry={() => router.refresh()}
        />
      ) : moreByAuthor.length === 0 ? (
        <EmptyState size="line" className="mt-1.5" title="No other page so far." />
      ) : (
        <>
          <ul>
            {moreByAuthor.map((other) => (
              <li key={other.address} className="mt-1.5">
                <button
                  type="button"
                  // A shortcut the browser offers, not a link in the page: recorded as typed.
                  onClick={() => go(other.address, { via: "typed" })}
                  className={`block w-full truncate font-serif text-[15px] leading-5 font-medium ${titleLink}`}
                >
                  {other.title}
                </button>
                <div className="truncate font-mono text-[12px] leading-[17px] text-muted">{other.address}</div>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
