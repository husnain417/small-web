import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/api";
import { addressNote, canPublish, publishProblems, starterHtml, type Draft } from "./publish-model";

const sites = [{ address: "tidepool.zz" }, { address: "kelp.zz" }];
const fail = (status: number, code: string, message: string, details?: string[]) =>
  new ApiError({ status, code, message, details });

describe("addressNote", () => {
  it("says nothing for an empty field", () => {
    expect(addressNote("  ", sites)).toEqual({ state: "empty", message: "" });
  });

  it("says available for a free address", () => {
    expect(addressNote("rye-starter.zz", sites)).toEqual({ state: "available", message: "Available. No one lives here." });
  });

  it("says when a page already lives there, whatever the case", () => {
    expect(addressNote(" Tidepool.ZZ ", sites)).toEqual({ state: "taken", message: "A page already lives here." });
  });

  it("gives a plain rule when the shape is obviously wrong", () => {
    expect(addressNote("rye starter.zz", sites).state).toBe("wrong");
    expect(addressNote("rye starter.zz", sites).message).toBe("No spaces in an address.");
    expect(addressNote("ryestarter", sites)).toEqual({ state: "wrong", message: "Needs a dot, as in kelp.zz." });
  });

  it("leaves everything else to the server", () => {
    // Not valid on the server (a path, an underscore), but not plainly wrong either.
    expect(addressNote("rye.zz/page", sites).state).toBe("available");
    expect(addressNote("rye_starter.zz", sites).state).toBe("available");
  });
});

describe("canPublish", () => {
  const draft: Draft = { address: "rye.zz", title: "Rye", html: "<p>Hello</p>", authorId: "1" };
  const ok = addressNote(draft.address, sites);

  it("needs an available address, a title, some HTML and an author", () => {
    expect(canPublish(draft, ok)).toBe(true);
    expect(canPublish({ ...draft, title: "   " }, ok)).toBe(false);
    expect(canPublish({ ...draft, html: " \n " }, ok)).toBe(false);
    expect(canPublish({ ...draft, authorId: null }, ok)).toBe(false);
    expect(canPublish(draft, addressNote("kelp.zz", sites))).toBe(false);
    expect(canPublish(draft, addressNote("no dot", sites))).toBe(false);
    expect(canPublish(draft, addressNote("", sites))).toBe(false);
  });
});

describe("publishProblems", () => {
  it("puts a taken address under the address", () => {
    const problems = publishProblems(fail(409, "address_taken", "kelp.zz is already taken."));
    expect(problems.fields.address).toMatch(/^A page already lives here\./);
    expect(problems.form).toBeUndefined();
    expect(problems.summary).toBe("Not published: a page already lives here");
  });

  it("puts an invalid address under the address, with the rule", () => {
    const problems = publishProblems(fail(400, "invalid_address", "That is not a valid address."));
    expect(problems.fields.address).toMatch(/^That is not a valid address\. Use letters, digits and hyphens/);
    expect(Object.keys(problems.fields)).toEqual(["address"]);
  });

  it("puts an empty page and a page that is too large under the HTML", () => {
    const empty = publishProblems(fail(400, "empty_page", "Nothing is left of the page after unsafe HTML is removed."));
    expect(empty.fields).toEqual({ html: "Nothing is left of the page after unsafe HTML is removed." });
    const large = publishProblems(fail(413, "payload_too_large", "The request is too large."));
    expect(large.fields.html).toMatch(/200 KB/);
    expect(large.summary).toBe("Not published: the page is too large");
  });

  it("sorts validation details by field", () => {
    const problems = publishProblems(
      fail(400, "validation_failed", "The request is not valid.", [
        "title: must have at least one visible character",
        "html: must be at most 200 KB",
        "authorId: must be a 24 character hex id",
      ]),
    );
    expect(problems.fields).toEqual({
      title: "The title must have at least one visible character.",
      html: "The page must be at most 200 KB.",
      author: "The author must be a 24 character hex id.",
    });
    expect(problems.form).toBeUndefined();
    expect(problems.summary).toBe("Not published: the title must have at least one visible character");
  });

  it("keeps a detail it cannot place, as a form message", () => {
    const problems = publishProblems(fail(400, "validation_failed", "The request is not valid.", ["colour: unknown field"]));
    expect(problems.fields).toEqual({});
    expect(problems.form).toBe("The request is not valid. colour: unknown field");
  });

  it("puts an unknown author under the picker", () => {
    expect(publishProblems(fail(400, "no_such_person", "No such person.")).fields.author).toBeDefined();
  });

  it("says nothing was published when the server is out of reach or broken", () => {
    const down = publishProblems(fail(0, "network_error", "The Small Web server could not be reached."));
    expect(down).toEqual({
      fields: {},
      form: "The Small Web server could not be reached. Nothing was published.",
      summary: "Not published: the server is out of reach",
    });
    expect(publishProblems(fail(500, "internal_error", "Something went wrong.")).form).toBe(
      "Something went wrong. Nothing was published.",
    );
    expect(publishProblems(new TypeError("boom")).form).toMatch(/Nothing was published/);
  });
});

describe("starterHtml", () => {
  it("is a small page, with a link when there is a page to link to", () => {
    expect(starterHtml("tidepool.zz")).toContain('<a href="tidepool.zz">');
    expect(starterHtml()).not.toContain("<a ");
    expect(starterHtml()).toContain("<h1>");
  });

  it("sets a readable size and room between the lines, and stays short", () => {
    expect(starterHtml()).toMatch(/body \{[^}]*font: 18px\/1\.6 /);
    expect(starterHtml("tidepool.zz").split("\n").length).toBeLessThanOrEqual(15);
  });
});

describe("publishProblems for a saved change", () => {
  it("says who may change a page, and speaks of saving", () => {
    const refused = publishProblems(new ApiError({ status: 403, code: "not_author", message: "Only the author may change this page." }), "saved");
    expect(refused.summary).toBe("Not saved: only the author can change this page");
    expect(refused.form).toContain("Only the author");
    const down = publishProblems(new ApiError({ status: 0, code: "network_error", message: "The Small Web server could not be reached." }), "saved");
    expect(down.form).toBe("The Small Web server could not be reached. Nothing was saved.");
    expect(down.summary).toBe("Not saved: the server is out of reach");
  });
});
