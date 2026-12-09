import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Person, SiteSummary } from "@/lib/api";
import { PersonProvider } from "@/lib/person";
import { ToastProvider } from "@/lib/toast";

const go = vi.fn();
const publishSite = vi.fn();

vi.mock("@/lib/trail", () => ({ useGo: () => go }));
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  publishSite: (...args: unknown[]) => publishSite(...args),
}));

const { ApiError } = await import("@/lib/api");
const { PublishForm } = await import("./PublishForm");

const people: Person[] = [
  { id: "1", name: "felix", siteCount: 0 },
  { id: "2", name: "mara", siteCount: 1 },
];
const sites: SiteSummary[] = [
  { address: "tidepool.zz", title: "Tidepool Notes", author: { id: "2", name: "mara" }, publishedAt: "2026-02-02T09:00:00.000Z" },
];

function setup(initialAddress = "") {
  render(
    <ToastProvider>
      <PersonProvider people={people}>
        <PublishForm sites={sites} initialAddress={initialAddress} />
      </PersonProvider>
    </ToastProvider>,
  );
  return {
    user: userEvent.setup(),
    address: screen.getByLabelText("Address") as HTMLInputElement,
    title: screen.getByLabelText(/^Title/) as HTMLInputElement,
    html: screen.getByLabelText("The page, in HTML") as HTMLTextAreaElement,
    author: screen.getByLabelText("Publishing as") as HTMLSelectElement,
    button: () => screen.getByRole("button", { name: /^Publish/ }) as HTMLButtonElement,
  };
}

beforeEach(() => {
  go.mockReset();
  publishSite.mockReset();
  window.localStorage.clear();
});
afterEach(cleanup);

describe("PublishForm", () => {
  it("starts with the browsing person, a starter page and a disabled button", () => {
    const form = setup();
    expect(form.author.value).toBe("1");
    expect(form.html.value).toContain("<h1>");
    expect(form.button().disabled).toBe(true);
  });

  it("takes the address from Nowhere", () => {
    expect(setup("seals.zz").address.value).toBe("seals.zz");
    expect(screen.getByText("Available. No one lives here.")).toBeTruthy();
  });

  it("notes the address as it is typed and only offers Publish when the form is whole", async () => {
    const form = setup();
    await form.user.type(form.address, "rye starter");
    expect(screen.getByText("No spaces in an address.")).toBeTruthy();
    await form.user.clear(form.address);
    await form.user.type(form.address, "rye");
    expect(screen.getByText("Needs a dot, as in kelp.zz.")).toBeTruthy();
    await form.user.clear(form.address);
    await form.user.type(form.address, "Tidepool.zz");
    expect(screen.getByText("A page already lives here.")).toBeTruthy();
    expect(form.address.getAttribute("aria-invalid")).toBe("true");
    await form.user.clear(form.address);
    await form.user.type(form.address, "rye.zz");
    expect(screen.getByText("Available. No one lives here.")).toBeTruthy();
    expect(form.button().disabled).toBe(true);
    await form.user.type(form.title, "Rye");
    expect(form.button().disabled).toBe(false);
    expect(form.button().textContent).toBe("Publish at rye.zz");
    await form.user.clear(form.html);
    expect(form.button().disabled).toBe(true);
  });

  it("publishes as the chosen person, toasts and opens the new page as typed", async () => {
    publishSite.mockResolvedValue({ address: "rye.zz" });
    const form = setup();
    await form.user.selectOptions(form.author, "2");
    expect(screen.getByText("Publishing as mara")).toBeTruthy();
    await form.user.type(form.address, " Rye.zz ");
    await form.user.type(form.title, "Rye");
    await form.user.click(form.button());
    await waitFor(() => expect(go).toHaveBeenCalledExactlyOnceWith("rye.zz", { via: "typed" }));
    expect(publishSite).toHaveBeenCalledExactlyOnceWith({ address: "Rye.zz", title: "Rye", html: form.html.value, authorId: "2" });
    expect(screen.getByText("Published rye.zz")).toBeTruthy();
    // Publishing as someone does not change who is browsing.
    expect(window.localStorage.getItem("smallweb:person")).toBeNull();
  });

  it("shows a refusal under its field and as a toast, and keeps what was typed", async () => {
    publishSite.mockRejectedValue(new ApiError({ status: 409, code: "address_taken", message: "rye.zz is already taken." }));
    const form = setup();
    await form.user.type(form.address, "rye.zz");
    await form.user.type(form.title, "Rye");
    await form.user.click(form.button());
    const alert = await screen.findByText(/^A page already lives here\. Someone published/);
    expect(alert.getAttribute("role")).toBe("alert");
    expect(form.address.getAttribute("aria-describedby")).toContain(alert.id);
    expect(screen.getByText("Not published: a page already lives here")).toBeTruthy();
    expect(go).not.toHaveBeenCalled();
    expect(form.address.value).toBe("rye.zz");
    expect(form.title.value).toBe("Rye");
    expect(form.html.value).toContain("<h1>");
    // The address is now known to be taken, so the button waits for another one.
    expect(form.button().disabled).toBe(true);
    await form.user.type(form.address, "2");
    expect(screen.queryByText(/^A page already lives here\. Someone published/)).toBeNull();
    expect(form.button().disabled).toBe(false);
  });

  it("shows a server validation message under the title and a network failure under the form", async () => {
    publishSite.mockRejectedValueOnce(
      new ApiError({ status: 400, code: "validation_failed", message: "The request is not valid.", details: ["title: must have at least one visible character"] }),
    );
    const form = setup();
    await form.user.type(form.address, "rye.zz");
    await form.user.type(form.title, "x");
    await form.user.click(form.button());
    expect(await screen.findByText("The title must have at least one visible character.")).toBeTruthy();
    expect(form.title.getAttribute("aria-invalid")).toBe("true");

    publishSite.mockRejectedValueOnce(new ApiError({ status: 0, code: "network_error", message: "The Small Web server could not be reached." }));
    await form.user.click(form.button());
    expect(await screen.findByText("The Small Web server could not be reached. Nothing was published.")).toBeTruthy();
    expect(form.button().disabled).toBe(false);
  });
});
