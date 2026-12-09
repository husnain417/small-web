"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState, type FormEvent } from "react";
import { searchPath } from "@/lib/trail";
import { Icon } from "./Icon";
import { toolField } from "./styles";

function SearchForm({ initial }: { initial: string }) {
  const router = useRouter();
  const [words, setWords] = useState(initial);

  function submit(event: FormEvent) {
    event.preventDefault();
    const query = words.trim();
    if (query !== "") router.push(searchPath(query));
  }

  return (
    <form role="search" onSubmit={submit} className={`${toolField} w-[236px] flex-none gap-1 pr-0.5 pl-3`}>
      <input
        aria-label="Search all pages"
        name="q"
        value={words}
        onChange={(event) => setWords(event.target.value)}
        placeholder="Search all pages"
        autoComplete="off"
        enterKeyHint="search"
        className="min-w-0 flex-1 bg-transparent text-[14px] text-ink outline-none"
      />
      <button
        type="submit"
        aria-label="Search"
        className="flex h-7 w-7 flex-none items-center justify-center rounded text-ink hover:bg-hover"
      >
        <Icon name="search" />
      </button>
    </form>
  );
}

/** On the search page the field shows the words searched; elsewhere it starts empty. */
function SearchFormForRoute() {
  const pathname = usePathname();
  const searched = useSearchParams().get("q") ?? "";
  const initial = pathname === "/search" ? searched : "";
  return <SearchForm key={`${pathname}?${initial}`} initial={initial} />;
}

/** The toolbar's search field. Submits to `/search?q=`. */
export function SearchField() {
  return (
    <Suspense fallback={<SearchForm initial="" />}>
      <SearchFormForRoute />
    </Suspense>
  );
}
