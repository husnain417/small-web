"use client";

import { useEffect, useId, useRef, useState } from "react";
import { usePerson } from "@/lib/person";
import { useToast } from "@/lib/toast";
import { Icon } from "./Icon";

/** "Browsing as": picks whose visits are recorded and whose history is shown. */
export function PersonPicker() {
  const { people, person, choose } = usePerson();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const listId = useId();

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div ref={root} className="relative flex-none">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        disabled={people.length === 0}
        onClick={() => setOpen((was) => !was)}
        className="m-colors m-press flex h-[34px] items-center gap-1.5 rounded-md px-2 text-[14px] text-ink hover:bg-hover"
      >
        <span className="text-[12px] text-muted">Browsing as</span>
        <span className="font-semibold">{person ? person.name : "nobody"}</span>
        <Icon name="chevron" size={14} />
      </button>
      {open && (
        <ul
          id={listId}
          role="listbox"
          aria-label="Browse as"
          className="m-drop absolute top-[38px] right-0 z-20 min-w-[180px] rounded-md border border-field bg-leaf py-1 shadow-popup"
        >
          {people.map((option) => {
            const selected = option.id === person?.id;
            return (
              <li key={option.id} role="option" aria-selected={selected}>
                <button
                  type="button"
                  onClick={() => {
                    choose(option.id);
                    if (!selected) toast.show(`Now browsing as ${option.name}`);
                    setOpen(false);
                  }}
                  className={`m-colors flex w-full items-baseline justify-between gap-4 px-3 py-1.5 text-left text-[14px] hover:bg-row ${
                    selected ? "font-semibold shadow-here" : ""
                  }`}
                >
                  <span>{option.name}</span>
                  <span className="text-[12px] font-normal text-muted tabular-nums">
                    {option.siteCount === 0
                      ? "no pages"
                      : option.siteCount === 1
                        ? "1 page"
                        : `${option.siteCount} pages`}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
