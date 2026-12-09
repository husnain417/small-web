"use client";

/**
 * "Browsing as". There are no accounts: the person is a name picked in the
 * toolbar and remembered in localStorage. It decides whose visits are recorded
 * and whose history is shown. It has nothing to do with the trail, which
 * belongs to the tab.
 */
import { createContext, useContext, useMemo, type ReactNode } from "react";
import type { Person } from "@/lib/api";
import { readStored, useStoredValue } from "@/lib/local-storage";

const STORAGE_NAME = "smallweb:person";

/** The stored person if they still exist, otherwise the first by name (the API sorts by name). */
export function pickPerson(people: Person[], storedId: string | null): Person | null {
  return people.find((person) => person.id === storedId) ?? people[0] ?? null;
}

/** Who is browsing right now, read fresh. For effects that run before React has caught up. */
export function readCurrentPerson(people: Person[]): Person | null {
  return pickPerson(people, readStored(STORAGE_NAME));
}

interface PersonContextValue {
  /** Everyone, sorted by name. Empty when the API could not be reached. */
  people: Person[];
  /** Null only when there are no people. */
  person: Person | null;
  choose(id: string): void;
}

const PersonContext = createContext<PersonContextValue | null>(null);

export function PersonProvider({ people, children }: { people: Person[]; children: ReactNode }) {
  const [storedId, choose] = useStoredValue(STORAGE_NAME);
  const value = useMemo(
    () => ({ people, person: pickPerson(people, storedId), choose }),
    [people, storedId, choose],
  );
  return <PersonContext value={value}>{children}</PersonContext>;
}

export function usePerson(): PersonContextValue {
  const value = useContext(PersonContext);
  if (!value) throw new Error("usePerson needs a PersonProvider above it.");
  return value;
}
