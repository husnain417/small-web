"use client";

import { usePathname, useRouter } from "next/navigation";
import { useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { useGo } from "@/lib/trail";
import { decodeSegment } from "@/lib/trail/model";
import { label, toolField } from "./styles";

/** The address shown is the one in the URL, which the server has already normalised. */
function addressOf(pathname: string): string {
  return pathname.startsWith("/b/") ? decodeSegment(pathname.slice(3)) : "";
}

/**
 * The address field. What is typed is sent as it is: the server normalises it.
 * Focus selects everything, Enter goes there, Escape puts the current address back.
 */
export function AddressBar() {
  const current = addressOf(usePathname());
  const router = useRouter();
  const go = useGo();
  const input = useRef<HTMLInputElement>(null);
  /** What is being typed. Null when the field just shows the current address. */
  const [draft, setDraft] = useState<string | null>(null);

  function submit(event: FormEvent) {
    event.preventDefault();
    const typed = (draft ?? current).trim();
    setDraft(null);
    input.current?.blur();
    // Home is what shows when the address bar is empty.
    if (typed === "") router.push("/");
    else go(typed, { via: "typed" });
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Escape") return;
    setDraft(null);
    event.currentTarget.blur();
  }

  return (
    <form onSubmit={submit} className={`${toolField} min-w-0 flex-1 gap-2.5 px-3`}>
      <label htmlFor="address" className={`${label} text-muted`}>
        Address
      </label>
      <input
        ref={input}
        id="address"
        name="address"
        value={draft ?? current}
        onChange={(event) => setDraft(event.target.value)}
        onFocus={(event) => event.currentTarget.select()}
        onBlur={() => setDraft(null)}
        onKeyDown={onKeyDown}
        placeholder="Type an address, such as tidepool.zz"
        autoComplete="off"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="go"
        className="min-w-0 flex-1 bg-transparent font-mono text-[14px] font-medium text-ink outline-none"
      />
    </form>
  );
}
