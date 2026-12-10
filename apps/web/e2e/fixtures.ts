import { test as base, expect } from "@playwright/test";
import { GATE_URL, NO_NAVIGATION_API } from "./env";

/**
 * The `test` every spec uses.
 *
 * - In the project named `NO_NAVIGATION_API` every page starts without
 *   `window.navigation`, as in a browser that does not have that API, before any
 *   script of the app runs. The same tests must then come out the same.
 * - After every test the API gate is opened again, whatever the test did to it.
 */
export const test = base.extend<{ gateReset: void }>({
  context: async ({ context }, run, testInfo) => {
    if (testInfo.project.name === NO_NAVIGATION_API) {
      await context.addInitScript(() => {
        delete (window as { navigation?: unknown }).navigation;
        if ("navigation" in window) {
          Object.defineProperty(window, "navigation", { value: undefined, configurable: true, writable: true });
        }
      });
    }
    await run(context);
  },
  gateReset: [
    async ({ request }, run) => {
      await run();
      await request.post(`${GATE_URL}/__gate`, { data: { mode: "pass" } });
    },
    { auto: true },
  ],
});

export { expect };

/** True in the project that runs without the Navigation API. */
export function withoutNavigationApi(): boolean {
  return test.info().project.name === NO_NAVIGATION_API;
}
