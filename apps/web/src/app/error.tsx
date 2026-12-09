"use client";

import { useEffect } from "react";
import { Strip } from "@/components/frame/Strip";
import { useToast } from "@/lib/toast";

/**
 * Shown under the toolbar when a page could not be put together, most often
 * because the API is not running. It is not a stop and records nothing.
 */
export default function ErrorPage({ retry }: { error: unknown; retry: () => void }) {
  const toast = useToast();
  useEffect(() => toast.errorOnce("out-of-reach", "The Small Web server did not answer."), [toast]);
  return (
    <>
      <Strip
        authored={false}
        title="Not reached"
        facts={["set by the browser", "the Small Web server did not answer"]}
      />
      <main className="flex min-h-0 flex-1 flex-col items-center overflow-auto bg-paper px-10 pt-[60px]">
        <h1 className="font-serif text-[38px] leading-[44px] font-medium tracking-[-0.01em]">
          The Small Web is out of reach
        </h1>
        <p className="mt-3 max-w-[34em] text-center font-serif text-[18px] leading-7 text-body">
          The browser could not get an answer from the server that keeps the pages. Nothing was recorded.
        </p>
        <button
          type="button"
          onClick={() => {
            toast.clearOnce("out-of-reach");
            retry();
          }}
          className="mt-6 h-[34px] rounded-md border border-field bg-leaf px-3 text-[14px] font-medium hover:bg-row"
        >
          Try again
        </button>
      </main>
    </>
  );
}
