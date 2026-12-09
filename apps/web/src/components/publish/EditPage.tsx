"use client";

import { useEffect, useState } from "react";
import { EmptyState, ErrorState } from "@/components/ui/EmptyState";
import { Loading } from "@/components/ui/Skeleton";
import { lookupSite, type Site, type SiteSummary } from "@/lib/api";
import { usePerson } from "@/lib/person";
import { useGo } from "@/lib/trail";
import { PublishForm, PublishLoading } from "./PublishForm";

type Found =
  | { state: "loading" }
  | { state: "failed" }
  | { state: "gone"; address: string }
  | { state: "ready"; site: Site };

/**
 * `/publish?edit=<address>`: the publish form, filled with a page that exists.
 * The page is fetched here, in the browser, so the form starts from what is
 * published now. Only its author is given the form: with no sign-in that is
 * whoever is browsing as that person, and the server checks it again on save.
 */
export function EditPage({ address, sites }: { address: string; sites: SiteSummary[] }) {
  const { person } = usePerson();
  const go = useGo();
  const [found, setFound] = useState<Found>({ state: "loading" });
  /** Counts "Try again", so the page is asked for once more. */
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let stale = false;
    lookupSite(address).then(
      (answer) => {
        if (stale) return;
        setFound(answer.found ? { state: "ready", site: answer.site } : { state: "gone", address: answer.address });
      },
      () => {
        if (!stale) setFound({ state: "failed" });
      },
    );
    return () => {
      stale = true;
    };
  }, [address, attempt]);

  if (found.state === "loading") {
    return (
      <Loading label="Loading the page to edit" className="h-full">
        <PublishLoading />
      </Loading>
    );
  }

  if (found.state === "ready" && person?.id === found.site.author.id) {
    return <PublishForm key={found.site.address} sites={sites} initialAddress={found.site.address} editing={found.site} />;
  }

  return (
    <div className="h-full overflow-auto bg-paper px-12 pt-8">
      <div className="max-w-[640px] border-t-2 border-ink">
        {found.state === "failed" ? (
          <ErrorState
            title={<>The page at {address} could not be loaded</>}
            help="The server that keeps it did not answer."
            onRetry={() => {
              setFound({ state: "loading" });
              setAttempt((was) => was + 1);
            }}
          />
        ) : found.state === "gone" ? (
          <EmptyState
            title={<>Nothing lives at {found.address}, so there is nothing to edit</>}
            help="The page may have been deleted. The address is free."
            action={{ label: "Publish something there", href: `/publish?address=${encodeURIComponent(found.address)}` }}
          />
        ) : (
          <EmptyState
            title={<>Only {found.site.author.name} can edit {found.site.address}</>}
            help={
              person
                ? `You are browsing as ${person.name}. Browse as ${found.site.author.name} to change this page.`
                : "Nobody is browsing, so nothing can be changed."
            }
            action={{ label: "Back to the page", onClick: () => go(found.site.address, { via: "typed" }) }}
          />
        )}
      </div>
    </div>
  );
}
