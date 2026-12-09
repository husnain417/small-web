"use client";

import { usePerson } from "@/lib/person";

/** The strip's second fact on History: whose history this is. */
export function HistoryFact() {
  const { person } = usePerson();
  if (!person) return <>kept under a name, and shown only to whoever browses as them</>;
  return (
    <>
      kept under the name {person.name}, and shown only to whoever browses as {person.name}
    </>
  );
}
