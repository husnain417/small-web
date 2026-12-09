import sanitizeHtml from 'sanitize-html';

/**
 * Publish-time sanitiser. Authors keep content HTML, `<style>` blocks, inline
 * `style` attributes and links. Everything that can run code, submit data,
 * load a remote resource or change how the page resolves URLs is dropped: any
 * tag or attribute not listed here (script, iframe, object, embed, img,
 * picture, source, video, audio, track, form and its controls, base, meta,
 * link, every `on*` handler) and any URL whose scheme is not listed.
 */
const OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: [
    ...sanitizeHtml.defaults.allowedTags,
    'style',
    'details',
    'summary',
  ],
  // `style` is allowed on purpose; the front end also sandboxes the page.
  allowVulnerableTags: true,
  allowedAttributes: {
    '*': ['style', 'class', 'id', 'title', 'lang', 'dir'],
    a: ['href', 'name', 'rel'],
    td: ['colspan', 'rowspan'],
    th: ['colspan', 'rowspan'],
  },
  // Schemeless values such as `tidepool.zz` are kept as written.
  allowedSchemes: ['http', 'https', 'mailto'],
  allowProtocolRelative: false,
  // Text inside these is dropped together with the tag.
  nonTextTags: ['script', 'style', 'textarea', 'option', 'xmp', 'title'],
};

/**
 * A tag that is removed although a browser shows it as a box, written with
 * text touching it on both sides. `[^<>]*` keeps the scan linear.
 */
const REMOVED_BOX_TAG_IN_TEXT =
  /(?<=[^\s<>])<\/?(?:img|picture|source|video|audio|track|iframe|object|embed|canvas|svg)(?![a-z0-9])[^<>]*>(?=[^\s<>])/gi;

export function sanitizeSiteHtml(html: string): string {
  // A space where such a tag was keeps "one<img>two" from becoming "onetwo".
  return sanitizeHtml(html.replace(REMOVED_BOX_TAG_IN_TEXT, ' $&'), OPTIONS);
}
