/**
 * The publish form as plain data. The browser only does a light check while
 * the person types; the server decides what a valid address, title and page
 * are, and its refusals are mapped here to the field they belong under.
 */
import { ApiError, type SiteSummary } from "@/lib/api";

export type AddressState = "empty" | "available" | "taken" | "wrong";

export interface AddressNote {
  state: AddressState;
  message: string;
}

/**
 * What to say beside the address while it is typed. Deliberately not the
 * server's rules: it only catches what is plainly not an address (a space, no
 * dot) and what is already in the list of sites. Anything else is "available"
 * until the server says otherwise.
 */
export function addressNote(text: string, sites: Pick<SiteSummary, "address">[]): AddressNote {
  const typed = text.trim();
  if (typed === "") return { state: "empty", message: "" };
  if (/\s/.test(typed)) return { state: "wrong", message: "No spaces in an address." };
  if (!typed.includes(".")) return { state: "wrong", message: "Needs a dot, as in kelp.zz." };
  if (sites.some((site) => site.address === typed.toLowerCase())) {
    return { state: "taken", message: "A page already lives here." };
  }
  return { state: "available", message: "Available. No one lives here." };
}

export interface Draft {
  address: string;
  title: string;
  html: string;
  authorId: string | null;
}

/** Whether the Publish button is offered. The server still has the last word. */
export function canPublish(draft: Draft, note: AddressNote): boolean {
  return note.state === "available" && draft.title.trim() !== "" && draft.html.trim() !== "" && draft.authorId !== null;
}

export type PublishField = "address" | "title" | "html" | "author";

export interface PublishProblems {
  /** One line per field the server refused. */
  fields: Partial<Record<PublishField, string>>;
  /** A problem that belongs to no field: the server is out of reach, or a bug. */
  form?: string;
  /** The same in a few words, for the toast. */
  summary: string;
}

const FIELD_OF: Record<string, PublishField> = { address: "address", title: "title", html: "html", authorId: "author" };
const FIELD_NAME: Record<PublishField, string> = { address: "The address", title: "The title", html: "The page", author: "The author" };

/**
 * Turns a failed `POST /sites`, or a failed `PUT /sites/:address` (`what` is then "saved"),
 * into messages under the right fields. Nothing typed is touched.
 */
export function publishProblems(error: unknown, what: "published" | "saved" = "published"): PublishProblems {
  if (!(error instanceof ApiError)) {
    return { fields: {}, form: `Something went wrong in the browser. Nothing was ${what}.`, summary: `Not ${what}` };
  }
  switch (error.code) {
    case "address_taken":
      return {
        fields: { address: "A page already lives here. Someone published at this address first; choose another." },
        summary: `Not ${what}: a page already lives here`,
      };
    case "invalid_address":
      return {
        fields: {
          address: `${error.message} Use letters, digits and hyphens, with a dot between the parts, such as kelp.zz.`,
        },
        summary: `Not ${what}: that is not a valid address`,
      };
    case "empty_page":
      return { fields: { html: error.message }, summary: `Not ${what}: nothing is left of the page` };
    case "no_such_person":
      return { fields: { author: "That person is no longer here. Choose another name." }, summary: `Not ${what}: no such person` };
    case "payload_too_large":
      return { fields: { html: "The page is too large. A page can be 200 KB at most." }, summary: `Not ${what}: the page is too large` };
    case "validation_failed": {
      const fields: Partial<Record<PublishField, string>> = {};
      const loose: string[] = [];
      for (const line of error.details ?? []) {
        const colon = line.indexOf(":");
        const field = colon > 0 ? FIELD_OF[line.slice(0, colon).trim()] : undefined;
        if (!field) loose.push(line);
        else if (!fields[field]) fields[field] = `${FIELD_NAME[field]} ${line.slice(colon + 1).trim()}.`;
      }
      const first = Object.values(fields)[0];
      return {
        fields,
        form: first === undefined || loose.length > 0 ? [error.message, ...loose].join(" ") : undefined,
        summary: `Not ${what}: ${first ? first.replace(/\.$/, "").replace(/^The /, "the ") : "the server refused it"}`,
      };
    }
    case "not_author":
      return {
        fields: {},
        form: "Only the author of this page can change it. Browse as the author, then save again.",
        summary: `Not ${what}: only the author can change this page`,
      };
    case "no_such_address":
      return { fields: {}, form: "This page no longer exists, so there is nothing to change.", summary: `Not ${what}: the page is gone` };
    case "bad_response":
      return { fields: {}, form: `The server could not do that. Nothing was ${what}.`, summary: `Not ${what}: the server could not do that` };
    case "network_error":
      return { fields: {}, form: `${error.message} Nothing was ${what}.`, summary: `Not ${what}: the server is out of reach` };
    default:
      return { fields: {}, form: `${error.message} Nothing was ${what}.`, summary: `Not ${what}` };
  }
}

/**
 * The page a new draft starts with. These colours are the sample author's, not
 * the browser's: they are page content, like any author's CSS.
 */
export function starterHtml(linkTo?: string): string {
  return [
    "<style>",
    "  body { background: #f3ead8; color: #3a2a1a;",
    "         font: 18px/1.6 Georgia, serif; }",
    "  main { max-width: 30em; margin: 3em auto; }",
    "  h1   { color: #7a4a1e; border-bottom: 1px solid; }",
    "  a    { color: #2f5d50; }",
    "</style>",
    "<main>",
    "  <h1>A new page</h1>",
    "  <p>Write what you like here. Plain HTML and",
    "  your own CSS, nothing else to learn.</p>",
    ...(linkTo
      ? ["  <p>To link to another page, use its address:", `  <a href="${linkTo}">a page worth reading</a>.</p>`]
      : []),
    "</main>",
  ].join("\n");
}
