import sanitizeHtml from 'sanitize-html';

/**
 * Tags that sit inside a line of text. They never separate words; every other
 * tag (blocks, `br`, table cells, unknown tags) does.
 */
const INLINE_TAGS =
  'a|abbr|b|bdi|bdo|big|cite|code|data|del|dfn|em|font|i|ins|kbd|mark|q|rp|rt|ruby|s|samp|small|span|strike|strong|sub|sup|time|tt|u|var|wbr';
const NOT_INLINE_TAG = new RegExp(
  `<(?!/?(?:${INLINE_TAGS})(?![a-z0-9]))`,
  'gi',
);

/**
 * Plain text of an HTML page, for the search index: no tags, no `script` or
 * `style` content, entities decoded, whitespace collapsed to single spaces.
 */
export function htmlToText(html: string): string {
  // A space before every tag that is not inline keeps "<p>one</p><p>two</p>"
  // from becoming "onetwo", while "<b>O</b>nce" stays one word.
  const stripped = sanitizeHtml(html.replace(NOT_INLINE_TAG, ' <'), {
    allowedTags: [],
    allowedAttributes: {},
    nonTextTags: ['script', 'style', 'textarea', 'option', 'xmp', 'title'],
  });
  // sanitize-html decodes every entity, then escapes only these four.
  return stripped
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&amp;', '&')
    .replace(/\s+/g, ' ')
    .trim();
}
