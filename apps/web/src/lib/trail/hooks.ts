"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import { ApiError, recordVisit } from "@/lib/api";
import { noteNavigationStart } from "@/lib/navigation-progress";
import { readCurrentPerson, usePerson } from "@/lib/person";
import { useToast } from "@/lib/toast";
import { createGo, type Go } from "./intent";
import {
  backStop,
  canGoBack,
  canGoForward,
  currentStop,
  forwardStop,
  isAddressStop,
  positionText,
} from "./model";
import { SERVER_TRAIL_STATE, getTrailStore, type TrailState } from "./store";
import type { StopInfo } from "./types";

/** The `errorOnce` key for a visit that could not be saved. */
const NOT_RECORDED = "visit-not-recorded";

const subscribe = (listener: () => void) => getTrailStore().subscribe(listener);
const getSnapshot = (): TrailState => getTrailStore().getState();
const getServerSnapshot = (): TrailState => SERVER_TRAIL_STATE;

/**
 * The trail of this tab and the controls that move along it. On the server and
 * during hydration `ready` is false and the trail is empty.
 */
export function useTrail() {
  const state = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  return useMemo(() => {
    const { trail } = state;
    return {
      ready: state.ready,
      /** False when the Navigation API is missing. Back and Forward still work. */
      supported: state.supported,
      trail,
      current: currentStop(trail),
      backStop: backStop(trail),
      forwardStop: forwardStop(trail),
      /** Without the Navigation API we cannot know, so the buttons stay enabled. */
      canGoBack: state.ready && (!state.supported || canGoBack(trail)),
      canGoForward: state.ready && (!state.supported || canGoForward(trail)),
      /** "trail 3 of 3", or an empty string before the trail is known. */
      position: positionText(trail),
      arrival: state.arrival,
      back: () => getTrailStore().back(),
      forward: () => getTrailStore().forward(),
      jumpTo: (key: string) => getTrailStore().jumpTo(key),
    };
  }, [state]);
}

/**
 * `go(address, { via, query })`: the one way to open an address from inside the
 * app. It notes why, then pushes `/b/<address>`. The visit is recorded when the
 * page arrives, by `useStopArrival`.
 */
export function useGo(): Go {
  const router = useRouter();
  return useMemo(
    () =>
      createGo({
        push: (path) => {
          noteNavigationStart();
          router.push(path);
        },
        currentAddress: () => {
          const stop = currentStop(getTrailStore().getState().trail);
          return isAddressStop(stop) ? stop.address : undefined;
        },
      }),
    [router],
  );
}

/**
 * Every screen calls this (through `Screen`) to say what the current stop is.
 * It names the stop on the trail and, for an address, records the visit: once
 * per arrival, never for a reload, as whoever is browsing at that moment.
 */
export function useStopArrival(stop: StopInfo): void {
  const { people } = usePerson();
  const toast = useToast();
  const state = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const seq = state.arrival?.seq;
  const { kind, address, query, title, author } = stop;

  useEffect(() => {
    getTrailStore().arrive({ kind, address, query, title, author }, (visit) => {
      const person = readCurrentPerson(people);
      if (!person) return;
      // History is a convenience. A visit that cannot be saved must not break browsing:
      // the person is told once, not once per page, until recording works again.
      recordVisit({ ...visit, personId: person.id }).then(
        () => toast.clearOnce(NOT_RECORDED),
        (error: unknown) =>
          toast.errorOnce(
            NOT_RECORDED,
            error instanceof ApiError && error.code === "network_error"
              ? "The server is out of reach. Visits are not being recorded."
              : "This visit could not be recorded in History.",
          ),
      );
    });
  }, [seq, kind, address, query, title, author, people, toast]);
}

/**
 * A named value kept with the current history entry, in sessionStorage. Use it
 * to put a screen back as it was when the person returns by Back or Forward,
 * for example a search results snapshot. `key` is null until the trail is
 * ready; read in an effect, after checking `key`.
 */
export function useEntryData<T>(name: string) {
  const state = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const key = state.ready ? (currentStop(state.trail)?.key ?? null) : null;
  const read = useCallback(
    (): T | undefined => (key === null ? undefined : getTrailStore().entries.getData<T>(key, name)),
    [key, name],
  );
  const write = useCallback(
    (value: T): void => {
      if (key !== null) getTrailStore().entries.setData(key, name, value);
    },
    [key, name],
  );
  return { key, read, write };
}
