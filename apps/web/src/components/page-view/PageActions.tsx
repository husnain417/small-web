"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Icon } from "@/components/frame/Icon";
import { quietButton, quietDanger } from "@/components/frame/styles";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { deleteSite, failureSentence, type SiteSummary } from "@/lib/api";
import { noteContentChanged } from "@/lib/content-stamp";
import { usePerson } from "@/lib/person";
import { useToast } from "@/lib/toast";

/** Where the publish screen opens an existing page for editing. */
export function editPath(address: string): string {
  return `/publish?edit=${encodeURIComponent(address)}`;
}

/**
 * "Edit page" and "Delete page", offered to the page's author and to nobody
 * else. There is no sign-in: the author is whoever is browsing as that person.
 * The server checks the same thing again. Drawn twice for a page: at the right
 * end of the strip and under "About this page", where everyone else reads who
 * may change the page.
 */
export function PageActions({ site, place }: { site: Pick<SiteSummary, "address" | "author">; place: "strip" | "panel" }) {
  const { person } = usePerson();
  const toast = useToast();
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const { address, author } = site;

  if (!person || person.id !== author.id) {
    return place === "panel" ? (
      <p className="mt-2.5 text-[12.5px] leading-[18px] text-muted">
        Only {author.name} can edit or delete this page.
      </p>
    ) : null;
  }

  async function remove(personId: string) {
    setBusy(true);
    try {
      await deleteSite(address, personId);
      noteContentChanged();
      toast.show(`Deleted ${address}`);
    } catch (error) {
      toast.error(`${address} was not deleted. ${failureSentence(error)}`);
      setBusy(false);
      setAsking(false);
      return;
    }
    setBusy(false);
    setAsking(false);
    // The same stop, asked for again: the server now answers that nothing lives here, and
    // every copy of a page the browser kept is dropped, so Home and Back show no stale one.
    router.refresh();
  }

  return (
    <span className={place === "panel" ? "mt-3 flex gap-2" : "ml-1 flex items-center gap-1.5"}>
      <Link href={editPath(address)} prefetch={false} className={quietButton}>
        <Icon name="publish" size={12} />
        Edit page
      </Link>
      <button type="button" onClick={() => setAsking(true)} className={`${quietButton} ${quietDanger}`}>
        <Icon name="trash" size={12} />
        Delete page
      </button>
      <ConfirmDialog
        open={asking}
        title={<>Delete {address}?</>}
        confirmLabel="Delete page"
        busyLabel="Deleting"
        busy={busy}
        onConfirm={() => void remove(person.id)}
        onCancel={() => setAsking(false)}
      >
        The page will be gone for everyone. Visits to it stay in history and will show as not found. The address
        becomes free again.
      </ConfirmDialog>
    </span>
  );
}
