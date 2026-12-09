"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Icon } from "@/components/frame/Icon";
import { formField, label } from "@/components/frame/styles";
import { SandboxedPage } from "@/components/page-view/SandboxedPage";
import { Skeleton, SkeletonLines } from "@/components/ui/Skeleton";
import { Spinner } from "@/components/ui/Spinner";
import { publishSite, updateSite, type Site, type SiteSummary } from "@/lib/api";
import { noteContentChanged } from "@/lib/content-stamp";
import { formatDate } from "@/lib/format";
import { usePerson } from "@/lib/person";
import { useToast } from "@/lib/toast";
import { useGo } from "@/lib/trail";
import { addressNote, canPublish, publishProblems, starterHtml, type PublishProblems } from "./publish-model";

const PREVIEW_DELAY_MS = 250;
const fieldLabel = `${label} text-muted`;
const fieldError = "mt-1 text-[12.5px] leading-[17px] font-medium text-accent";
const nothing = () => {};

/** The text a moment ago, so the preview is redrawn when typing pauses and not on every key. */
function useSettled(value: string, delay: number): string {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(value), delay);
    return () => window.clearTimeout(timer);
  }, [value, delay]);
  return settled;
}

/**
 * Publish: one address, one title, one page of HTML, signed with a name. The
 * preview on the right draws the HTML in the same sandboxed frame as a
 * published page. The browser checks only what is plain to see; the server
 * decides, and what it refuses is shown under the field it refused.
 *
 * With `editing` the same form changes a page that exists: the address and the
 * author are fixed, the title and the HTML start as they are published, and
 * the button saves. `EditPage` fetches the page and checks who is browsing.
 */
export function PublishForm({
  sites,
  initialAddress,
  editing,
}: {
  sites: SiteSummary[];
  initialAddress: string;
  /** The page being changed, as the server has it now. */
  editing?: Site;
}) {
  const { people, person } = usePerson();
  const go = useGo();
  const toast = useToast();
  const ids = useId();

  /** Null until the person picks a name: until then it is whoever is browsing. */
  const [pickedAuthor, setPickedAuthor] = useState<string | null>(null);
  const [address, setAddress] = useState(initialAddress);
  const [title, setTitle] = useState(editing?.title ?? "");
  const [html, setHtml] = useState(() => editing?.html ?? starterHtml(sites[0]?.address));
  const [problems, setProblems] = useState<PublishProblems | null>(null);
  const [sending, setSending] = useState(false);
  /** Addresses the server said were taken after the list of sites was fetched. */
  const [lost, setLost] = useState<string[]>([]);
  const gutter = useRef<HTMLDivElement>(null);

  const author = editing
    ? (people.find((one) => one.id === editing.author.id) ?? null)
    : (people.find((one) => one.id === pickedAuthor) ?? person);
  const note = addressNote(address, [...sites, ...lost.map((taken) => ({ address: taken }))]);
  const ready = editing
    ? title.trim() !== "" && html.trim() !== "" && person !== null
    : canPublish({ address, title, html, authorId: author?.id ?? null }, note);
  const previewHtml = useSettled(html, PREVIEW_DELAY_MS);
  const lines = html.split("\n").length;
  const shownAddress = address.trim();

  function clear(field: keyof PublishProblems["fields"]) {
    setProblems((was) => (was ? { ...was, form: undefined, fields: { ...was.fields, [field]: undefined } } : was));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    // A change is asked for by whoever is browsing, and the server lets only the author through.
    const signer = editing ? person : author;
    if (!ready || sending || !signer) return;
    setSending(true);
    setProblems(null);
    try {
      let site: Site;
      if (editing) {
        site = await updateSite(editing.address, { title, html, personId: signer.id });
        toast.show(`Saved ${site.address}`);
      } else {
        site = await publishSite({ address: shownAddress, title, html, authorId: signer.id });
        toast.show(`Published ${site.address}`);
      }
      // Entries of this tab that were drawn before the change ask the server again when returned to.
      noteContentChanged();
      // The author opens their own page: nothing was followed or searched, so it is typed.
      go(site.address, { via: "typed" });
    } catch (error) {
      const found = publishProblems(error, editing ? "saved" : "published");
      setProblems(found);
      if (found.fields.address?.startsWith("A page already lives here")) {
        setLost((was) => [...was, shownAddress.toLowerCase()]);
      }
      toast.error(found.summary);
      setSending(false);
    }
  }

  const addressProblem = problems?.fields.address;
  const noteTone = note.state === "available" ? "text-ink" : "text-accent";

  return (
    <div className="flex h-full bg-paper">
      <form
        onSubmit={submit}
        noValidate
        aria-label={editing ? "Edit page" : "A new page"}
        className="flex w-[600px] flex-none flex-col gap-[11px] overflow-y-auto border-r border-rule px-7 py-4"
      >
        <div className="flex items-baseline justify-between border-b-2 border-ink pb-1.5">
          <h1 className="font-serif text-[26px] leading-[30px] font-medium tracking-[-0.01em]">
            {editing ? "Edit page" : "A new page"}
          </h1>
          <span className="text-[13px] text-muted">
            {editing ? `Published ${formatDate(editing.publishedAt)}, changes go live when saved` : "Draft, not yet published"}
          </span>
        </div>

        <div>
          <div className="flex gap-4">
            <div className="flex w-[136px] flex-none flex-col gap-1">
              <label htmlFor={`${ids}-author`} className={fieldLabel}>
                {editing ? "Written by" : "Publishing as"}
              </label>
              <div className={`${formField} relative h-9`}>
                <select
                  id={`${ids}-author`}
                  value={author?.id ?? ""}
                  disabled={people.length === 0 || editing !== undefined}
                  aria-invalid={problems?.fields.author ? true : undefined}
                  aria-describedby={`${ids}-author-help`}
                  onChange={(event) => {
                    const next = people.find((one) => one.id === event.target.value);
                    if (!next) return;
                    setPickedAuthor(next.id);
                    clear("author");
                    toast.show(`Publishing as ${next.name}`);
                  }}
                  className="h-full w-full cursor-pointer appearance-none rounded-md bg-transparent pr-8 pl-2.5 text-[15px] font-semibold text-ink disabled:cursor-default disabled:opacity-100"
                >
                  {people.length === 0 && <option value="">nobody</option>}
                  {editing && !author && <option value="">{editing.author.name}</option>}
                  {people.map((one) => (
                    <option key={one.id} value={one.id}>
                      {one.name}
                    </option>
                  ))}
                </select>
                {!editing && <Icon name="chevron" size={14} className="pointer-events-none absolute top-[10px] right-2.5" />}
              </div>
            </div>

            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <label htmlFor={`${ids}-address`} className={fieldLabel}>
                Address
              </label>
              <div className={`${formField} flex h-9 items-center gap-2.5 px-2.5 ${editing ? "bg-strip" : ""}`}>
                <input
                  id={`${ids}-address`}
                  value={address}
                  readOnly={editing !== undefined}
                  onChange={(event) => {
                    setAddress(event.target.value);
                    clear("address");
                  }}
                  aria-invalid={!editing && (addressProblem || note.state === "taken" || note.state === "wrong") ? true : undefined}
                  aria-describedby={`${ids}-address-note ${ids}-address-problem`}
                  placeholder="such as kelp.zz"
                  autoComplete="off"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  className="min-w-0 flex-1 bg-transparent font-mono text-[14px] font-medium text-ink outline-none focus-visible:outline-none"
                />
                <span
                  id={`${ids}-address-note`}
                  role="status"
                  className={`flex flex-none items-center gap-[5px] text-[13px] font-medium whitespace-nowrap ${editing ? "text-muted" : noteTone}`}
                >
                  {/* Keyed by the state, so the mark is drawn in each time the address becomes free. */}
                  {!editing && note.state === "available" && (
                    <Icon key="free" name="check" size={14} strokeWidth={1.6} className="m-draw" />
                  )}
                  {editing ? "Locked" : note.message}
                </span>
              </div>
            </div>
          </div>
          <p id={`${ids}-address-problem`} role="alert" className={addressProblem ? fieldError : "hidden"}>
            {addressProblem}
          </p>
          {problems?.fields.author && (
            <p role="alert" className={fieldError}>
              {problems.fields.author}
            </p>
          )}
          <p id={`${ids}-author-help`} className="mt-1 text-[12.5px] leading-[17px] text-muted">
            {editing
              ? "An address cannot change, and neither can the author. To move a page, publish it at a new address and delete this one."
              : "Defaults to who is browsing; change it to publish as someone else."}
          </p>
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor={`${ids}-title`} className={fieldLabel}>
            Title{" "}
            <span className="text-[12.5px] font-normal tracking-normal normal-case">
              shown in the browser&rsquo;s strip, in History and in search
            </span>
          </label>
          <input
            id={`${ids}-title`}
            value={title}
            onChange={(event) => {
              setTitle(event.target.value);
              clear("title");
            }}
            aria-invalid={problems?.fields.title ? true : undefined}
            aria-describedby={`${ids}-title-problem`}
            placeholder="What the page is called"
            autoComplete="off"
            className={`${formField} h-9 px-2.5 font-serif text-[18px] font-medium text-ink focus-visible:outline-offset-0`}
          />
          <p id={`${ids}-title-problem`} role="alert" className={problems?.fields.title ? fieldError : "hidden"}>
            {problems?.fields.title}
          </p>
        </div>

        <div className="flex min-h-[180px] flex-1 flex-col gap-1">
          <label htmlFor={`${ids}-html`} className={fieldLabel}>
            The page, in HTML
          </label>
          <div className={`${formField} flex min-h-0 flex-1 overflow-hidden font-mono text-[13px] leading-[19px]`}>
            <div
              ref={gutter}
              aria-hidden="true"
              className="w-[38px] flex-none overflow-hidden border-r border-hairline bg-strip pt-2 pr-2 text-right text-faint tabular-nums select-none"
            >
              {Array.from({ length: lines }, (_, at) => (
                <div key={at}>{at + 1}</div>
              ))}
              {/* Room for the textarea's own scrollbar, so the last numbers line up. */}
              <div className="h-8" />
            </div>
            <textarea
              id={`${ids}-html`}
              value={html}
              onChange={(event) => {
                setHtml(event.target.value);
                clear("html");
              }}
              onScroll={(event) => {
                if (gutter.current) gutter.current.scrollTop = event.currentTarget.scrollTop;
              }}
              aria-invalid={problems?.fields.html ? true : undefined}
              aria-describedby={`${ids}-html-problem ${ids}-html-help`}
              wrap="off"
              spellCheck={false}
              autoCapitalize="none"
              autoCorrect="off"
              className="min-w-0 flex-1 resize-none bg-transparent px-3 pt-2 text-ink outline-none focus-visible:outline-offset-[-2px]"
            />
          </div>
          <p id={`${ids}-html-problem`} role="alert" className={problems?.fields.html ? fieldError : "hidden"}>
            {problems?.fields.html}
          </p>
        </div>

        <dl id={`${ids}-html-help`} className="grid grid-cols-[auto_1fr] gap-x-2.5 text-[13px] leading-[18px] text-body">
          <dt className="font-semibold text-ink">A page can contain</dt>
          <dd>text and headings, your own CSS, links to other addresses.</dd>
          <dt className="font-semibold text-ink">Removed when drawn</dt>
          <dd>scripts, forms and images. Authors cannot use them.</dd>
        </dl>

        {problems?.form && (
          <p role="alert" className="text-[13px] leading-[18px] font-medium text-accent">
            {problems.form}
          </p>
        )}

        <div className="flex items-center gap-4">
          <button
            type="submit"
            disabled={!ready || sending}
            aria-busy={sending ? true : undefined}
            className="m-colors m-press flex h-10 max-w-[300px] flex-none items-center gap-2 rounded-md bg-accent px-[18px] text-[15px] font-semibold text-white hover:bg-accent-dark disabled:bg-disabled"
          >
            {sending ? <Spinner className="h-4 w-4" /> : <Icon name={editing ? "check" : "publish"} />}
            <span className="truncate">
              {editing
                ? sending
                  ? "Saving"
                  : "Save changes"
                : sending
                  ? "Publishing"
                  : note.state === "available"
                    ? `Publish at ${shownAddress}`
                    : "Publish"}
            </span>
          </button>
          <p className="text-[13px] leading-[18px] text-muted">
            {editing
              ? `Readers of ${editing.address} see the change at once.`
              : author
              ? `It goes live at once, signed ${author.name}, and joins Newly published on the home page.`
              : "Nobody is here to sign it, so it cannot be published."}
          </p>
        </div>
      </form>

      <section aria-label="Preview" className="flex min-w-0 flex-1 flex-col gap-2.5 bg-desk px-7 py-4">
        <div className="flex h-[38px] flex-none items-baseline justify-between gap-4 pb-2 whitespace-nowrap">
          <h2 className={fieldLabel}>Preview, as readers will see it</h2>
          <span className="truncate text-[13px] text-muted">Redrawn as you type. Links do nothing here.</span>
        </div>

        <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-md border border-dash shadow-preview">
          <div className="flex h-[30px] flex-none items-center gap-2.5 border-b border-rule bg-strip px-3.5 text-[12.5px] whitespace-nowrap text-muted">
            <span aria-hidden="true" className="h-[9px] w-[9px] flex-none rounded-full bg-muted" />
            <span className="max-w-[260px] truncate font-serif text-[14px] font-medium text-ink">
              {title.trim() || "Untitled"}
            </span>
            {author && <span>by {author.name}</span>}
            <span aria-hidden="true" className="h-3 w-px flex-none bg-field" />
            <span>{editing ? "changes not yet saved" : "not yet published"}</span>
            <span className="ml-auto text-[10px] font-semibold tracking-[0.09em] uppercase">Author&rsquo;s page, sandboxed</span>
          </div>
          <div className="min-h-0 flex-1">
            {previewHtml.trim() === "" ? (
              <div className="flex h-full flex-col items-center bg-leaf px-8 pt-16 text-center">
                <p className="font-serif text-[21px] leading-7 font-medium text-ink">Nothing to preview yet</p>
                <p className="mt-1 text-[14px] leading-[21px] text-muted">Write the page on the left and it is drawn here.</p>
              </div>
            ) : (
              // The same containment as a published page. Links are cancelled and lead nowhere here.
              <SandboxedPage
                html={previewHtml}
                title={`Preview of ${title.trim() || "the new page"}`}
                onFollow={nothing}
                onHover={nothing}
                onReady={nothing}
                onScroll={nothing}
              />
            )}
          </div>
        </div>

        <p className="flex-none text-[12.5px] leading-[18px] text-muted">
          The strip above the page is ours. It is the one place a page cannot draw, so readers always know whose words
          they are reading.
        </p>
      </section>
    </div>
  );
}

/** Publish while its route is on its way: the form's and the preview's places. */
export function PublishLoading() {
  return (
    <div className="flex h-full">
      <div className="flex w-[600px] flex-none flex-col gap-4 border-r border-rule px-7 py-4">
        <div className="border-b-2 border-ink pb-1.5 font-serif text-[26px] leading-[30px] font-medium tracking-[-0.01em]">
          A new page
        </div>
        <Skeleton className="h-9 w-full rounded-md" />
        <Skeleton className="h-9 w-full rounded-md" />
        <SkeletonLines count={6} />
      </div>
      <div className="min-w-0 flex-1 bg-desk px-7 py-4">
        <Skeleton className="h-3 w-[220px]" />
        <div className="mt-8">
          <SkeletonLines count={4} />
        </div>
      </div>
    </div>
  );
}
