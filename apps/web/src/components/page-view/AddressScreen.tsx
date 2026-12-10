"use client";

import { useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { Screen } from "@/components/frame/Screen";
import { formatDate } from "@/lib/format";
import { getTrailStore, useTrail } from "@/lib/trail";
import { isAddressStop, stopMatchesUrl } from "@/lib/trail/model";
import { AboutThisPage } from "./AboutThisPage";
import { Nowhere } from "./Nowhere";
import { NowhereMentions } from "./NowhereMentions";
import { PageActions } from "./PageActions";
import { PageView } from "./PageView";
import type { PageCopy } from "./page-copy";

/**
 * The screen for an address: an author's page in its frame, or Nowhere. It
 * draws whatever `copy` says, and so serves both arrivals:
 *
 * - a fresh one, where `copy` has just come from the server. The copy is then
 *   kept with the trail stop, for the return;
 * - a return by Back or Forward (`ReturnGate`), where `copy` is the one that
 *   was kept. Nothing is written then, and `notice` says if the address has
 *   changed since.
 */
export function AddressScreen({
  copy,
  asLeft = false,
  notice,
  onChanged,
}: {
  copy: PageCopy;
  /** True when `copy` is a kept one, drawn for a return. */
  asLeft?: boolean;
  /** A line for the strip: the address is not as this copy shows it any more. */
  notice?: ReactNode;
  /** The page was deleted from here, or its lists should be asked for again. Default: ask the server for this route again. */
  onChanged?: () => void;
}) {
  const router = useRouter();
  const trail = useTrail();
  const changed = onChanged ?? (() => router.refresh());
  const { address } = copy;

  // The history entry this screen is drawn for. During a Back or Forward the
  // trail is already on another stop while this screen is still up.
  const current = trail.current;
  const entryKey =
    current &&
    isAddressStop(current) &&
    current.address === address &&
    typeof window !== "undefined" &&
    stopMatchesUrl({ kind: "page", address, title: "" }, window.location.pathname, window.location.search)
      ? current.key
      : null;

  // What is on screen is what a return to this stop must show.
  useEffect(() => {
    if (asLeft || entryKey === null) return;
    getTrailStore().entries.writeCopy(entryKey, copy);
  }, [asLeft, entryKey, copy]);

  if (copy.found) {
    const { site } = copy;
    return (
      <Screen
        stop={{ kind: "page", address, title: site.title, author: site.author.name }}
        facts={[`by ${site.author.name}`, `published ${formatDate(site.publishedAt)}`]}
        panel={<AboutThisPage site={site} moreByAuthor={copy.moreByAuthor} onChanged={changed} />}
        actions={<PageActions site={{ address, author: site.author }} place="strip" onDeleted={changed} />}
        notice={notice}
        asLeft={asLeft}
      >
        <PageView address={address} title={site.title} html={site.html} />
      </Screen>
    );
  }

  const { word, mentions, authors } = copy;
  return (
    <Screen
      stop={{ kind: "nowhere", address, title: address }}
      name="No such page"
      facts={["set by the browser", "no author, no publish date"]}
      panel={
        <p className="mt-2.5 border-t border-hairline pt-2.5 text-[12.5px] leading-[18px] text-muted">
          A dead end is still a stop. It stays on the trail and in History, marked as not found.
        </p>
      }
      notice={notice}
      asLeft={asLeft}
    >
      <Nowhere
        address={address}
        word={word}
        mentionCount={mentions === null ? null : mentions.length}
        mentions={
          mentions !== null && mentions.length > 0 ? (
            <NowhereMentions word={word} results={mentions} authors={authors} />
          ) : null
        }
      />
    </Screen>
  );
}
