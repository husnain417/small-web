"use client";

import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Snippet } from "@/components/common/Snippet";
import { suggestSites, type SiteSummary, type SuggestResponse } from "@/lib/api";
import { Loading, Skeleton } from "@/components/ui/Skeleton";
import { Spinner } from "@/components/ui/Spinner";
import { noteNavigationStart } from "@/lib/navigation-progress";
import { searchPath, useGo } from "@/lib/trail";
import { Icon } from "./Icon";
import {
  SUGGEST_LIMIT,
  buildRows,
  pagesLine,
  plainRow,
  splitMatch,
  type Rest,
  type Row,
} from "./omnibox-model";
import { label, matchMark, toolField } from "./styles";

/** How long the field is left alone before the server is asked about what is in it. */
export const SUGGEST_DELAY_MS = 120;

const PLACEHOLDER = "Search every page, or type an address";
const NOTHING: Rest = { value: "", kind: "empty" };

/**
 * The two sizes of the one field. Only measures and type sizes differ. In both,
 * a page row's text starts where the text of the icon rows starts (`pageRow`'s
 * left padding is the box padding, the icon and the gap).
 */
const SIZES = {
  toolbar: {
    box: `${toolField} gap-2.5 pr-0.5 pl-3`,
    boxFocused: "",
    boxAtRest: "",
    icon: 16,
    input: "text-[14px]",
    addressInput: "font-mono text-[14px] font-medium",
    button: "h-7 w-7 rounded",
    // Under the toolbar the page does not scroll, so on a short window the list scrolls itself.
    list: "top-[38px] max-h-[calc(100dvh-56px)] overflow-y-auto rounded-md",
    row: "h-10 gap-2.5 px-3 text-[14px]",
    pageRow: "py-[7px] pr-3 pl-[38px]",
    title: "font-serif text-[15.5px] leading-5 font-medium",
    snippet: "text-[13.5px] leading-[18px]",
    header: "px-3",
    note: "py-2 pr-3 pl-[38px]",
    words: "font-serif text-[15.5px] font-medium italic",
  },
  home: {
    box: "flex h-14 items-center gap-3 rounded-lg border bg-leaf pr-1.5 pl-[18px]",
    boxFocused: "border-accent shadow-focus",
    boxAtRest: "border-dash shadow-field",
    icon: 20,
    input: "font-serif text-[20px]",
    addressInput: "font-serif text-[20px]",
    button: "h-11 w-11 rounded-md",
    list: "top-[62px] overflow-hidden rounded-lg",
    row: "h-12 gap-3 px-[18px] text-[15px]",
    pageRow: "py-[9px] pr-[18px] pl-[50px]",
    title: "font-serif text-[17px] leading-[22px] font-medium",
    snippet: "text-[14.5px] leading-5",
    header: "px-[18px]",
    note: "py-2.5 pr-[18px] pl-[50px]",
    words: "font-serif text-[17px] font-medium italic",
  },
} as const;

type Size = keyof typeof SIZES;

/** What Enter does with the highlighted row. Shown on that row only. */
const ENTER_WORDS: Record<Row["kind"], string> = {
  address: "to go there",
  page: "to open it",
  search: "to search",
};

function EnterHint({ kind }: { kind: Row["kind"] }) {
  return (
    <span className="ml-auto flex flex-none items-center gap-1.5 text-[12.5px] font-normal whitespace-nowrap text-muted">
      <kbd className="flex h-[22px] items-center gap-[5px] rounded border border-b-2 border-dash bg-leaf px-[7px] font-sans text-[12px] font-medium text-ink">
        Return
        <Icon name="enter" size={12} />
      </kbd>
      {ENTER_WORDS[kind]}
    </span>
  );
}

/** Author text with the typed letters marked, when they were found in it. Printed as text only. */
function Marked({ text, letters }: { text: string; letters: string | null }) {
  if (letters === null) return text;
  const [before, match, after] = splitMatch(text, letters);
  return (
    <>
      {before}
      {match && <mark className={matchMark}>{match}</mark>}
      {after}
    </>
  );
}

function RowBody({ row, active, size }: { row: Row; active: boolean; size: Size }) {
  const s = SIZES[size];
  if (row.kind === "address") {
    return (
      <div className={`flex items-center whitespace-nowrap ${s.row}`}>
        <Icon name="typed" size={s.icon} className="text-muted" />
        <span className="min-w-0 truncate">
          Go to the address <span className="font-mono font-medium">{row.address}</span>
        </span>
        <span className="flex-none text-[13px] text-muted">
          {row.exists ? "a page lives there" : "nothing lives there yet"}
        </span>
        {active && <EnterHint kind="address" />}
      </div>
    );
  }
  if (row.kind === "search") {
    return (
      <div className={`flex items-center whitespace-nowrap ${s.row}`}>
        <Icon name="search" size={s.icon} />
        <span className="min-w-0 truncate font-semibold">
          Search every page for <span className={s.words}>{row.query}</span>
        </span>
        {active && <EnterHint kind="search" />}
      </div>
    );
  }
  const { page, letters } = row;
  return (
    <div className={s.pageRow}>
      <div className="flex items-baseline justify-between gap-3 whitespace-nowrap">
        <span className={`min-w-0 flex-1 truncate ${s.title}`}>
          <Marked text={page.title} letters={page.matchedIn === "title" ? letters : null} />
        </span>
        <span className="max-w-[60%] min-w-0 flex-none truncate text-[12.5px] text-muted">
          <span className="font-mono text-[12px]">
            <Marked text={page.address} letters={page.matchedIn === "address" ? letters : null} />
          </span>
          , by {page.author.name}
        </span>
      </div>
      {/* Always a second line, so a row is the same height with or without the hint. */}
      <div className="flex min-h-[22px] items-center gap-3">
        <p className={`min-w-0 flex-1 truncate font-serif text-body ${s.snippet}`}>
          <Snippet segments={page.snippet} />
        </p>
        {active && <EnterHint kind="page" />}
      </div>
    </div>
  );
}

/**
 * The browser's one field, in the toolbar and (large) on Home: a combobox for
 * both searching and going somewhere. As the person types, a list opens under
 * it with what the text could mean: the address itself, the pages that contain
 * the letters (asked of `GET /suggest` on every keystroke) and a search of
 * every page. The arrow keys move through it, Enter or a click follows a row,
 * Escape closes the list and, pressed again, puts the field back as it was.
 *
 * What is typed is only ever printed as text and sent as it is: the server
 * normalises addresses.
 */
export function Omnibox({
  size,
  rest = NOTHING,
  sites,
  onOpenChange,
  className = "",
}: {
  size: Size;
  /** What the field shows when nobody is typing in it. */
  rest?: Rest;
  /** Every site, when the screen already has the list: used to say whether a typed address is lived at. */
  sites?: SiteSummary[];
  /** Told when the list opens or closes, so the page can clear what would show around it. */
  onOpenChange?(open: boolean): void;
  /** Where the field sits and how wide it is. */
  className?: string;
}) {
  const s = SIZES[size];
  const go = useGo();
  const router = useRouter();
  /** What is being typed. Null when the field just shows `rest`. */
  const [draft, setDraft] = useState<string | null>(null);
  const [focused, setFocused] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  /**
   * The row the arrow keys or the pointer moved to, by its id, so it stays
   * highlighted when rows arrive around it. Null until then: the default row is highlighted.
   */
  const [moved, setMoved] = useState<string | null>(null);
  /**
   * What the server last answered. It stays on screen while the next answer is
   * on its way, so the list does not flicker. Null after a failure.
   */
  const [answer, setAnswer] = useState<SuggestResponse | null>(null);
  /** The text the server last answered for, and whether that answer was a failure. */
  const [settled, setSettled] = useState<{ text: string; failed: boolean } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();

  // Ask once the typing pauses. A request for text that has since changed is
  // cancelled, and an answer that still arrives for it is dropped.
  const typed = draft?.trim() ?? "";
  useEffect(() => {
    if (typed === "") return;
    const gaveUp = new AbortController();
    const timer = window.setTimeout(() => {
      suggestSites(typed, SUGGEST_LIMIT, gaveUp.signal).then(
        (found) => {
          if (gaveUp.signal.aborted) return;
          setAnswer(found);
          setSettled({ text: typed, failed: false });
        },
        () => {
          // Said in one quiet line: the address row and the search row are still offered.
          if (gaveUp.signal.aborted) return;
          setAnswer(null);
          setSettled({ text: typed, failed: true });
        },
      );
    }, SUGGEST_DELAY_MS);
    return () => {
      window.clearTimeout(timer);
      gaveUp.abort();
    };
  }, [typed]);

  const text = draft ?? rest.value;
  const showsAddress = draft === null && rest.kind === "address";
  const { rows, defaultIndex, total } = useMemo(() => buildRows(draft ?? "", answer, sites), [draft, answer, sites]);
  const open = focused && !dismissed && rows.length > 0;
  const movedAt = moved === null ? -1 : rows.findIndex((row) => row.id === moved);
  const active = movedAt >= 0 ? movedAt : defaultIndex;
  const optionId = (at: number) => `${listId}-${at}`;
  const pageRows = rows.filter((row) => row.kind === "page").length;
  /** The first answer for the text in the field is still on its way. */
  const asking = typed !== "" && settled?.text !== typed;

  const reportOpen = useEffectEvent((now: boolean) => onOpenChange?.(now));
  useEffect(() => reportOpen(open), [open]);

  // A row reached with the arrow keys is brought into view when the list or the page scrolls.
  useEffect(() => {
    if (open) document.getElementById(`${listId}-${active}`)?.scrollIntoView?.({ block: "nearest" });
  }, [open, active, listId]);

  function change(next: string) {
    setDraft(next);
    setMoved(null);
    setDismissed(false);
    // Nothing is asked for an empty field, and nothing found earlier is shown for it.
    if (next.trim() === "") {
      setAnswer(null);
      setSettled(null);
    }
  }

  /** Back to showing `rest`, with nothing kept of what was typed. */
  function putBack() {
    setDraft(null);
    setMoved(null);
    setDismissed(false);
    setAnswer(null);
    setSettled(null);
  }

  /** Every way of opening an address from this field is the person typing, so it is `typed`. */
  function follow(row: Row | null) {
    putBack();
    input.current?.blur();
    // Home is what shows when the field is empty.
    if (row === null || row.kind === "search") noteNavigationStart();
    if (row === null) router.push("/");
    else if (row.kind === "address") go(row.address, { via: "typed" });
    else if (row.kind === "page") go(row.page.address, { via: "typed" });
    else router.push(searchPath(row.query));
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (text.trim() === "") return;
      event.preventDefault();
      if (!open) {
        // Opens the list for what the field shows, without moving through it.
        if (draft === null) setDraft(text);
        setDismissed(false);
        return;
      }
      const step = event.key === "ArrowDown" ? 1 : -1;
      setMoved(rows[(active + step + rows.length) % rows.length].id);
    } else if (event.key === "Enter") {
      event.preventDefault();
      // With the list closed no row is chosen: an address is gone to, words are searched for.
      follow(open ? rows[active] : plainRow(text));
    } else if (event.key === "Escape") {
      event.preventDefault();
      if (open) {
        setDismissed(true);
        setMoved(null);
      } else {
        putBack();
        event.currentTarget.blur();
      }
    }
  }

  return (
    <div className={`relative ${className}`}>
      <div className={`${s.box} ${focused ? s.boxFocused : s.boxAtRest}`}>
        {showsAddress ? (
          <span aria-hidden="true" className={`${label} flex-none text-muted`}>
            Address
          </span>
        ) : (
          <Icon name="search" size={s.icon} strokeWidth={1.4} className="text-muted" />
        )}
        <input
          ref={input}
          role="combobox"
          aria-label={PLACEHOLDER}
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open ? optionId(active) : undefined}
          value={text}
          onChange={(event) => change(event.target.value)}
          onFocus={(event) => {
            setFocused(true);
            event.currentTarget.select();
          }}
          onBlur={() => {
            setFocused(false);
            putBack();
          }}
          onKeyDown={onKeyDown}
          placeholder={PLACEHOLDER}
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="go"
          className={`min-w-0 flex-1 bg-transparent text-ink outline-none focus-visible:outline-none ${
            showsAddress ? s.addressInput : s.input
          }`}
        />
        {asking && focused && <Spinner label="Looking for pages" className="h-3.5 w-3.5 animate-appear text-muted" />}
        {draft !== null && draft !== "" ? (
          <button
            type="button"
            aria-label="Clear"
            // The field keeps the focus, so clearing does not put the old value back.
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              change("");
              input.current?.focus();
            }}
            className={`m-colors flex flex-none items-center justify-center text-ink hover:bg-hover ${s.button}`}
          >
            <Icon name="cross" />
          </button>
        ) : (
          size === "home" && (
            <button
              type="button"
              aria-label="Go"
              onClick={() => input.current?.focus()}
              className={`m-colors flex flex-none items-center justify-center text-ink hover:bg-hover ${s.button}`}
            >
              <Icon name="arrowRight" size={18} />
            </button>
          )
        )}
      </div>

      <ul
        id={listId}
        role="listbox"
        aria-label="What this could mean"
        hidden={!open}
        // Keep the field focused while a row is pressed, so the click lands before the list closes.
        onMouseDown={(event) => event.preventDefault()}
        // Above the strip, the trail panel and an author's page.
        className={`m-drop absolute right-0 left-0 z-30 border border-dash bg-leaf shadow-list ${s.list}`}
      >
        {open &&
          rows.map((row, at) => {
            const here = at === active;
            const firstPage = row.kind === "page" && rows[at - 1]?.kind !== "page";
            return (
              <li key={row.id} role="presentation">
                {firstPage && (
                  <div
                    className={`${label} flex h-7 items-center justify-between gap-3 border-y border-hairline bg-strip whitespace-nowrap text-muted ${s.header}`}
                  >
                    <span>Pages</span>
                    <span className="min-w-0 truncate text-[12.5px] font-normal tracking-normal normal-case">
                      {pagesLine(pageRows, total)}
                    </span>
                  </div>
                )}
                {row.kind === "search" && pageRows === 0 && (
                  // Never an empty box: with no page rows, the list says why.
                  <div className={`text-[13px] leading-[18px] text-muted ${at > 0 ? "border-t border-hairline" : ""} ${s.note}`}>
                    {asking ? (
                      <Loading label="Looking for pages" className="flex flex-col gap-2 py-1">
                        <Skeleton className="h-3.5 w-2/5" />
                        <Skeleton className="h-3 w-3/5" />
                      </Loading>
                    ) : settled?.failed ? (
                      "Pages could not be looked up just now"
                    ) : (
                      "No page contains these letters"
                    )}
                  </div>
                )}
                <div
                  id={optionId(at)}
                  role="option"
                  aria-selected={here}
                  onPointerMove={() => {
                    if (!here) setMoved(row.id);
                  }}
                  onClick={() => follow(row)}
                  className={`m-colors cursor-pointer text-ink ${here ? "bg-chosen shadow-here" : ""} ${
                    row.kind === "search" && at > 0 ? "border-t border-rule" : ""
                  } ${row.kind === "page" && rows[at + 1]?.kind === "page" ? "border-b border-hairline" : ""}`}
                >
                  <RowBody row={row} active={here} size={size} />
                </div>
              </li>
            );
          })}
      </ul>
    </div>
  );
}
