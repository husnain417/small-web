import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const home = { key: "k1", kind: "home" as const, title: "Home", via: "typed" as const };
const trail = {
  ready: true,
  supported: true,
  trail: { stops: [home], index: 0, dropped: [] },
  current: home,
  backStop: undefined,
  forwardStop: undefined,
  canGoBack: false,
  canGoForward: false,
  position: "trail 1 of 1",
  arrival: { seq: 1, type: "load" },
  back() {},
  forward() {},
  jumpTo() {},
};

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh() {}, push() {} }), usePathname: () => "/" }));
vi.mock("@/lib/trail", () => ({
  useTrail: () => trail,
  useStopArrival: () => undefined,
  useGo: () => () => undefined,
  getTrailStore: () => ({ entries: { getData: () => undefined, setData: () => undefined } }),
}));

const { Screen } = await import("./Screen");

function renderHome() {
  render(
    <Screen stop={{ kind: "home", title: "Home" }} facts={["set by the browser"]}>
      <p>the front page</p>
    </Screen>,
  );
}

beforeEach(() => window.localStorage.clear());
afterEach(cleanup);

describe("the trail panel", () => {
  it("is drawn on Home when it is open, with the trail and no About this page", () => {
    renderHome();
    const panel = screen.getByRole("complementary", { name: "Your trail" });
    expect(panel.textContent).toContain("You are here");
    expect(panel.textContent).toContain("Back has nowhere to go");
    expect(panel.textContent).not.toContain("About this page");
    expect(panel.parentElement?.dataset.open).toBe("true");
  });

  it("is not drawn on Home when it was closed", () => {
    window.localStorage.setItem("smallweb:trail-panel", "off");
    renderHome();
    expect(screen.queryByRole("complementary", { name: "Your trail" })).toBeNull();
  });
});
