"use client";

import { useEffect, useEffectEvent, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Snippet } from "@/components/common/Snippet";
import { Icon } from "@/components/frame/Icon";
import { label, listTitle, matchMark, tag } from "@/components/frame/styles";
import { searchSites, type SearchResult, type SiteSummary } from "@/lib/api";
import { buildSuggestions, splitMatch, type Suggestion } from "./suggestions";

/** How long the field is left alone before Search is asked about what is in it. */
export const SEARCH_DELAY_MS = 200;

function AddressRow({ option }: { option: Suggestion & { kind: "address" } }) {
  return (
    <div className="flex h-12 items-center gap-3 px-[18px] whitespace-nowrap">
      <Icon name="typed" className="text-muted" />
      <span className="min-w-0 truncate text-[15px]">
        Go to the address <span className="font-mono font-medium">{option.address}</span>
      </span>
      <span className={`${tag} border-dash text-muted`}>Address</span>
      <span className="ml-auto flex-none text-[13px] text-muted">
        {option.exists ? "a page lives there" : "nothing lives there yet"}
      </span>
    </div>
  );
}

function PageRow({ option, typed }: { option: Suggestion & { kind: "page" }; typed: string }) {
  const { site, snippet } = option;
  const [before, match, after] = splitMatch(site.title, typed);
  return (
    // The left padding is the icon column of the other rows, so every row's text starts on one edge.
    <div className="py-[9px] pr-[18px] pl-[46px]">
      <div className="flex items-baseline justify-between gap-3 whitespace-nowrap">
        <span className={`min-w-0 truncate ${listTitle}`}>
          {before}
          {match && <mark className={matchMark}>{match}</mark>}
          {after}
        </span>
        <span className="flex-none text-[12.5px] text-muted">
          <span className="font-mono text-[12px]">{site.address}</span>
          {site.author && `, by ${site.author.name}`}
        </span>
      </div>
      {snippet && (
        <p className="truncate font-serif text-[14.5px] leading-5 text-body">
          <Snippet segments={snippet} />
        </p>
      )}
    </div>
  );
}

function SearchRow({ option, active }: { option: Suggestion & { kind: "search" }; active: boolean }) {
  return (
    <div className="flex h-[50px] items-center gap-3 px-[18px] whitespace-nowrap">
      <Icon name="search" />
      <span className="min-w-0 truncate text-[15px] font-semibold">
        Search every page for <span className="font-serif text-[17px] font-medium italic">{option.query}</span>
      </span>
      {active && (
        <span className="ml-auto flex flex-none items-center gap-2 text-[12.5px] font-normal text-muted">
          press
          <kbd className="flex h-[22px] items-center gap-[5px] rounded border border-b-2 border-dash bg-leaf px-[7px] font-sans text-[12px] font-medium text-ink">
            Return
            <Icon name="enter" size={12} />
          </kbd>
        </span>
      )}
    </div>
  );
}

/**
 * Home's one field: a combobox. Typing opens a list of what the text could
 * mean; the arrow keys move through it, Enter or a click chooses, Escape closes
 * it. The list is opaque and sits above the page.
 */
export function HomeField({
  sites,
  onChoose,
  onOpenChange,
}: {
  sites: SiteSummary[];
  onChoose(option: Suggestion): void;
  /** Told when the list opens or closes, so the page can clear what would show around it. */
  onOpenChange?(open: boolean): void;
}) {
  const [text, setText] = useState("");
  const [focused, setFocused] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  /**
   * The row the arrow keys moved to, by its id, so it stays highlighted when rows
   * arrive around it. Null until a key is pressed: then the default row is highlighted.
   */
  const [moved, setMoved] = useState<string | null>(null);
  /**
   * What Search last answered. It stays on screen while the next answer is on
   * its way, so the list does not flicker between the two kinds of rows.
   */
  const [found, setFound] = useState<SearchResult[] | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();

  // Ask Search once the typing pauses. An answer for text that has since changed is dropped.
  const typed = text.trim();
  useEffect(() => {
    if (typed === "") return;
    const gaveUp = new AbortController();
    const timer = window.setTimeout(() => {
      searchSites(typed, gaveUp.signal).then(
        (answer) => {
          if (!gaveUp.signal.aborted) setFound(answer.results);
        },
        () => {
          // Said nowhere: the title and address matches are simply what is offered.
          if (!gaveUp.signal.aborted) setFound(null);
        },
      );
    }, SEARCH_DELAY_MS);
    return () => {
      window.clearTimeout(timer);
      gaveUp.abort();
    };
  }, [typed]);

  const { options, defaultIndex, matchCount, matchedBy } = useMemo(
    () => buildSuggestions(text, sites, found ?? []),
    [text, sites, found],
  );
  const open = focused && !dismissed && options.length > 0;
  const movedAt = moved === null ? -1 : options.findIndex((option) => option.id === moved);
  const active = movedAt >= 0 ? movedAt : defaultIndex;
  const optionId = (at: number) => `${listId}-${at}`;

  const reportOpen = useEffectEvent((now: boolean) => onOpenChange?.(now));
  useEffect(() => reportOpen(open), [open]);

  function change(next: string) {
    setText(next);
    setMoved(null);
    setDismissed(false);
    // Nothing is asked for an empty field, and nothing found earlier is shown for it.
    if (next.trim() === "") setFound(null);
  }

  function choose(option: Suggestion) {
    setDismissed(true);
    onChoose(option);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (options.length === 0) return;
      event.preventDefault();
      if (!open) {
        setDismissed(false);
        return;
      }
      const step = event.key === "ArrowDown" ? 1 : -1;
      setMoved(options[(active + step + options.length) % options.length].id);
    } else if (event.key === "Enter") {
      if (options.length === 0) return;
      event.preventDefault();
      // With the list closed, Enter does what the default row would.
      choose(options[open ? active : defaultIndex]);
    } else if (event.key === "Escape" && open) {
      event.preventDefault();
      setDismissed(true);
      setMoved(null);
    }
  }

  const pageRows = options.filter((option) => option.kind === "page").length;

  return (
    <div className="relative z-20 mt-6 w-[640px] max-w-full">
      <div
        className={`flex h-14 items-center gap-3 rounded-lg border bg-leaf pr-1.5 pl-[18px] ${
          focused ? "border-accent shadow-focus" : "border-dash shadow-field"
        }`}
      >
        <Icon name="search" size={20} strokeWidth={1.4} className="text-muted" />
        <input
          ref={input}
          role="combobox"
          aria-label="Search every page, or type an address"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open ? optionId(active) : undefined}
          value={text}
          onChange={(event) => change(event.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onKeyDown={onKeyDown}
          placeholder="Search every page, or type an address"
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          className="min-w-0 flex-1 bg-transparent font-serif text-[20px] text-ink outline-none focus-visible:outline-none"
        />
        {text === "" ? (
          <button
            type="button"
            aria-label="Go"
            onClick={() => input.current?.focus()}
            className="flex h-11 w-11 flex-none items-center justify-center rounded-md text-ink hover:bg-hover"
          >
            <Icon name="arrowRight" size={18} />
          </button>
        ) : (
          <button
            type="button"
            aria-label="Clear"
            onClick={() => {
              change("");
              input.current?.focus();
            }}
            className="flex h-11 w-11 flex-none items-center justify-center rounded-md text-ink hover:bg-hover"
          >
            <Icon name="cross" />
          </button>
        )}
      </div>

      <ul
        id={listId}
        role="listbox"
        aria-label="What this could mean"
        hidden={!open}
        // Keep the field focused while a row is pressed, so the click lands before the list closes.
        onMouseDown={(event) => event.preventDefault()}
        className="absolute top-[62px] right-0 left-0 overflow-hidden rounded-lg border border-dash bg-leaf shadow-list"
      >
        {open &&
          options.map((option, at) => {
            const here = at === active;
            const firstPage = option.kind === "page" && options[at - 1]?.kind !== "page";
            return (
              <li key={option.id} role="presentation">
                {firstPage && (
                  <div
                    className={`${label} flex h-7 items-center justify-between border-y border-hairline bg-strip px-[18px] text-muted`}
                  >
                    <span>Pages</span>
                    <span className="text-[12.5px] font-normal tracking-normal normal-case">
                      {matchedBy === "word"
                        ? `${pageRows} of ${matchCount} that use ${/\s/.test(typed) ? "these words" : "the word"}`
                        : pageRows === matchCount
                          ? "title or address has these letters"
                          : `${pageRows} of ${matchCount} with these letters`}
                    </span>
                  </div>
                )}
                <div
                  id={optionId(at)}
                  role="option"
                  aria-selected={here}
                  onPointerMove={() => {
                    if (!here) setMoved(option.id);
                  }}
                  onClick={() => choose(option)}
                  className={`cursor-pointer text-ink ${here ? "bg-chosen shadow-here" : ""} ${
                    option.kind === "search" && at > 0 ? "border-t border-rule" : ""
                  } ${option.kind === "page" && options[at + 1]?.kind === "page" ? "border-b border-hairline" : ""}`}
                >
                  {option.kind === "address" && <AddressRow option={option} />}
                  {option.kind === "page" && <PageRow option={option} typed={typed} />}
                  {option.kind === "search" && <SearchRow option={option} active={here} />}
                </div>
              </li>
            );
          })}
      </ul>
    </div>
  );
}
