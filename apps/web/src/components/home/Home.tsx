"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { VIA_ICON, VIA_WORD } from "@/components/frame/arrival-words";
import { Icon } from "@/components/frame/Icon";
import { Omnibox } from "@/components/frame/Omnibox";
import { label, listTitle, stagger, textLink } from "@/components/frame/styles";
import { EmptyState, ErrorState } from "@/components/ui/EmptyState";
import { Loading, Skeleton } from "@/components/ui/Skeleton";
import { getVisits, type HistoryItem, type SiteSummary } from "@/lib/api";
import { formatWhen } from "@/lib/format";
import { usePerson } from "@/lib/person";
import { useToast } from "@/lib/toast";
import { useGo } from "@/lib/trail";
import { describeWeb, writers } from "./home-model";

const RECENT = 4;
const NEWEST = 5;

const heading = `${label} mb-2 flex justify-between leading-5 text-muted`;
const item = "border-t border-hairline last:border-b";
const row = "block w-full py-[9px] text-left text-ink";
const note = "text-[12.5px] leading-[18px] text-muted";

/** Rows on their way, in the measures of a row of the three lists. */
function RowsSkeleton({ count }: { count: number }) {
  return (
    <Loading>
      <ul>
        {Array.from({ length: count }, (_, at) => (
          <li key={at} className={`${item} py-[9px]`}>
            <Skeleton className={`mt-1 h-[14px] ${at % 2 === 0 ? "w-3/4" : "w-3/5"}`} />
            <Skeleton className="mt-[9px] mb-1 h-[10px] w-2/5" />
          </li>
        ))}
      </ul>
    </Loading>
  );
}

type Recent = { state: "loading" } | { state: "failed" } | { state: "ready"; personId: string; items: HistoryItem[] };

/** "Pick up where you left off": the last few pages whoever is browsing opened. */
function PickUp() {
  const { person } = usePerson();
  const go = useGo();
  const toast = useToast();
  const [recent, setRecent] = useState<Recent>({ state: "loading" });
  /** Counts "Try again", so the list is asked for once more. */
  const [attempt, setAttempt] = useState(0);
  const personId = person?.id;

  useEffect(() => {
    if (!personId) return;
    let stale = false;
    getVisits({ personId, limit: RECENT }).then(
      (page) => {
        if (!stale) setRecent({ state: "ready", personId, items: page.items });
      },
      () => {
        if (stale) return;
        setRecent({ state: "failed" });
        toast.error("History could not be loaded.");
      },
    );
    return () => {
      stale = true;
    };
  }, [personId, toast, attempt]);

  let body: ReactNode;
  if (!person) {
    body = <EmptyState size="line" title="Nobody is browsing, so there is no history to show." />;
  } else if (recent.state === "failed") {
    body = (
      <ErrorState
        size="line"
        title="History could not be loaded."
        onRetry={() => {
          setRecent({ state: "loading" });
          setAttempt((was) => was + 1);
        }}
      />
    );
  } else if (recent.state === "loading" || recent.personId !== person.id) {
    body = <RowsSkeleton count={RECENT} />;
  } else if (recent.items.length === 0) {
    body = <EmptyState size="line" title="Nothing yet." help="Pages you open will appear here." />;
  } else {
    const now = new Date();
    body = (
      <>
        <ul>
          {recent.items.map((visit, at) => (
            <li key={visit.id} style={stagger(at)} className={`m-rise ${item}`}>
              <button type="button" onClick={() => go(visit.address, { via: "history" })} className={`${row} group`}>
                {visit.exists ? (
                  <span className={`block truncate m-underline ${listTitle}`}>{visit.title ?? visit.address}</span>
                ) : (
                  <span className="block truncate font-serif text-[17px] leading-[22px] italic m-underline">
                    Nothing at this address
                  </span>
                )}
                <span className={`flex items-center gap-1.5 ${note}`}>
                  <span className="min-w-0 truncate font-mono text-[12px]">{visit.address}</span>
                  <span className="ml-auto flex-none tabular-nums">{formatWhen(visit.at, now)}</span>
                  <Icon name={VIA_ICON[visit.via]} size={13} />
                  <span className="w-[42px] flex-none">{VIA_WORD[visit.via]}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
        <p className={`${note} mt-3`}>
          These are {person.name}&rsquo;s. Browse as someone else and this list changes with you.
        </p>
      </>
    );
  }

  return (
    <section style={stagger(0)} className="m-rise pt-4 pr-7">
      <h2 className={heading}>
        Pick up where you left off
        <Link href="/history" prefetch={false} className={`${textLink} text-[13px] font-normal tracking-normal normal-case`}>
          All history
        </Link>
      </h2>
      {body}
    </section>
  );
}

/**
 * Home: what shows when the address bar is empty. The browser's one field in
 * its large size, two shortcuts, and three lists of real data. Everything
 * that opens an address here is a shortcut the browser offers, so it is
 * recorded as `typed`; the "left off" rows reopen history and are `history`.
 */
export function Home({ sites }: { sites: SiteSummary[] }) {
  const { people } = usePerson();
  const go = useGo();
  const toast = useToast();
  const [listOpen, setListOpen] = useState(false);

  function wander() {
    if (sites.length === 0) {
      toast.error("There is no page to wander to yet.");
      return;
    }
    const { address } = sites[Math.floor(Math.random() * sites.length)];
    toast.show(`Wandered to ${address}`);
    go(address, { via: "typed" });
  }

  return (
    <div className="flex h-full flex-col items-center overflow-auto bg-paper px-10">
      <h1 className="mt-[60px] font-serif text-[46px] leading-[54px] font-medium tracking-[-0.015em]">The Small Web</h1>
      <p className="mt-1 font-serif text-[17px] leading-[22px] text-muted italic">{describeWeb(sites)}</p>

      <Omnibox size="home" sites={sites} onOpenChange={setListOpen} className="mt-6 w-[640px] max-w-full flex-none" />

      <div className="mt-3.5 flex items-center gap-4 text-[14px] leading-[22px]">
        <button type="button" onClick={wander} className="flex items-center gap-1.5 text-ink m-underline">
          <Icon name="compass" size={15} />
          Wander to a random page
        </button>
        <span aria-hidden="true" className="h-3.5 w-px bg-field" />
        <Link href="/publish" prefetch={false} className="flex items-center gap-1.5 text-ink m-underline">
          <Icon name="publish" size={15} />
          Publish a page
        </Link>
      </div>

      {/* Hidden while the suggestion list is open, so nothing reads through or around it. */}
      <div
        className={`mt-11 grid w-[1120px] max-w-full flex-none grid-cols-3 border-t border-ink pb-8 ${
          listOpen ? "invisible" : ""
        }`}
      >
        <PickUp />

        <section style={stagger(1)} className="m-rise border-l border-rule px-7 pt-4">
          <h2 className={heading}>Newly published</h2>
          {sites.length === 0 ? (
            <EmptyState size="line" title="Nothing has been published yet." />
          ) : (
            <ul>
              {sites.slice(0, NEWEST).map((site, at) => (
                <li key={site.address} style={stagger(at + 1)} className={`m-rise ${item}`}>
                  <button type="button" onClick={() => go(site.address, { via: "typed" })} className={`${row} group`}>
                    <span className={`block truncate m-underline ${listTitle}`}>{site.title}</span>
                    <span className={`flex justify-between gap-3 ${note}`}>
                      <span className="min-w-0 truncate font-mono text-[12px]">{site.address}</span>
                      <span className="flex-none">by {site.author.name}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section style={stagger(2)} className="m-rise border-l border-rule pt-4 pl-7">
          <h2 className={heading}>Who writes here</h2>
          {people.length === 0 ? (
            <EmptyState size="line" title="Nobody has a name here yet." />
          ) : (
            <ul>
              {writers(people, sites).map(({ person, addresses, count }, at) => (
                <li key={person.id} style={stagger(at + 2)} className={`m-rise ${item} py-[9px]`}>
                  <div className="flex items-baseline justify-between gap-3">
                    <span
                      className={
                        addresses.length > 0
                          ? `truncate ${listTitle}`
                          : "truncate font-serif text-[17px] leading-[22px] text-muted italic"
                      }
                    >
                      {person.name}
                    </span>
                    <span className={`flex-none text-[13px] tabular-nums ${addresses.length > 0 ? "text-body" : "text-muted"}`}>
                      {count}
                    </span>
                  </div>
                  {addresses.length > 0 ? (
                    <div className="font-mono text-[11.5px] leading-[18px] text-muted">
                      {addresses.map((address, at) => (
                        <span key={address}>
                          {at > 0 && ", "}
                          <button type="button" onClick={() => go(address, { via: "typed" })} className="m-colors m-underline hover:text-ink">
                            {address}
                          </button>
                        </span>
                      ))}
                    </div>
                  ) : (
                    <div className={note}>Has a name here, and no page so far.</div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

/** Home while the server fetches the sites: the wordmark, the field's place and the three lists as skeleton rows. */
export function HomeLoading() {
  return (
    <div className="flex h-full flex-col items-center overflow-hidden px-10">
      <div className="mt-[60px] font-serif text-[46px] leading-[54px] font-medium tracking-[-0.015em]">The Small Web</div>
      <Skeleton className="mt-[9px] mb-1 h-[14px] w-[320px]" />
      <Skeleton className="mt-6 h-14 w-[640px] max-w-full flex-none rounded-lg" />
      <div className="mt-[94px] grid w-[1120px] max-w-full flex-none grid-cols-3 border-t border-ink pb-8">
        <section className="pt-4 pr-7">
          <h2 className={heading}>Pick up where you left off</h2>
          <RowsSkeleton count={RECENT} />
        </section>
        <section className="border-l border-rule px-7 pt-4">
          <h2 className={heading}>Newly published</h2>
          <RowsSkeleton count={NEWEST} />
        </section>
        <section className="border-l border-rule pt-4 pl-7">
          <h2 className={heading}>Who writes here</h2>
          <RowsSkeleton count={RECENT} />
        </section>
      </div>
    </div>
  );
}
