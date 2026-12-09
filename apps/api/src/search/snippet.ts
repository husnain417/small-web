/** A piece of a snippet. The front end highlights the ones with `match`. */
export interface SnippetSegment {
  text: string;
  match: boolean;
}

export const SNIPPET_LENGTH = 160;
/** How much of the snippet comes before the first match. */
const LEAD = 50;
/**
 * A word as the text index sees it: letters, digits and underscores, with
 * apostrophes inside it kept (`o'clock`, `snake_case_name`, `__dunder__`).
 */
const WORD = /[\p{L}\p{N}_]+(?:'[\p{L}\p{N}_]+)*/gu;
const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;

/**
 * The English words MongoDB's text index ignores. A query word on this list
 * did not make the page match, so the snippet does not centre on it or mark
 * it. Copied whole from the MongoDB server source,
 * `src/mongo/db/fts/stop_words_english.txt` (174 words).
 */
const STOP_WORDS = new Set(
  `a about above after again against all am an and any are aren't as at be
  because been before being below between both but by can't cannot could
  couldn't did didn't do does doesn't doing don't down during each few for
  from further had hadn't has hasn't have haven't having he he'd he'll he's
  her here here's hers herself him himself his how how's i i'd i'll i'm i've
  if in into is isn't it it's its itself let's me more most mustn't my myself
  no nor not of off on once only or other ought our ours ourselves out over
  own same shan't she she'd she'll she's should shouldn't so some such than
  that that's the their theirs them themselves then there there's these they
  they'd they'll they're they've this those through to too under until up very
  was wasn't we we'd we'll we're we've were weren't what what's when when's
  where where's which while who who's whom why why's with won't would wouldn't
  you you'd you'll you're you've your yours yourself yourselves`.split(/\s+/),
);

/** The words of a search query, lowercased. Everything else is dropped. */
export function queryTerms(query: string): string[] {
  const words = query.toLowerCase().match(WORD) ?? [];
  // A run of underscores alone is punctuation, not a word.
  return [...new Set(words.filter((word) => LETTER_OR_DIGIT.test(word)))];
}

/** Lowercase, without accents: the index finds `café` for `cafe`. */
const fold = (word: string) =>
  word.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');

/** Drops one common ending and a doubled last letter: `running` to `run`. */
function roughStem(word: string): string {
  const stem = word.replace(/(?:ing|ed|es|s)$/, '');
  if (stem.length < 3) return word;
  return stem.replace(/([^aeiou])\1$/, '$1');
}

/**
 * Stands in for the stemming the text index does, which the API cannot see.
 * A word matches a term when their rough stems are equal (`running` and
 * `run`), or when they start the same and differ only in a short ending
 * (`walking` and `walks`, `stories` and `story`).
 */
function matchesTerm(word: string, term: string): boolean {
  if (term.length < 3) return word === term;
  if (roughStem(word) === roughStem(term)) return true;
  let shared = 0;
  while (shared < term.length && word[shared] === term[shared]) shared++;
  return shared >= Math.max(3, term.length - 3) && word.length - shared <= 3;
}

/**
 * About `SNIPPET_LENGTH` characters of `text` around the first word that
 * matches a term, cut at word boundaries, with every matching word in it
 * marked. With no match in `text` it is the start of the text, unmarked.
 */
export function buildSnippet(text: string, terms: string[]): SnippetSegment[] {
  const wanted = terms.map(fold).filter((term) => !STOP_WORDS.has(term));
  const hits = [...text.matchAll(WORD)]
    .filter((word) => wanted.some((term) => matchesTerm(fold(word[0]), term)))
    .map((word) => ({ start: word.index, end: word.index + word[0].length }));

  let start = Math.max(0, (hits[0]?.start ?? 0) - LEAD);
  let end = Math.min(text.length, start + SNIPPET_LENGTH);
  // Do not cut a word in half at either edge,
  // unless that would lose the first match (a very long unbroken word).
  if (start > 0) {
    start = Math.min(text.indexOf(' ', start) + 1, hits[0]?.start ?? 0);
  }
  if (end < text.length) {
    const space = text.lastIndexOf(' ', end);
    if (space >= (hits[0]?.end ?? start + 1)) end = space;
  }

  const segments: SnippetSegment[] = [];
  const push = (from: number, to: number, match: boolean) => {
    if (to > from) segments.push({ text: text.slice(from, to), match });
  };
  let at = start;
  for (const hit of hits) {
    if (hit.start < at || hit.end > end) continue;
    push(at, hit.start, false);
    push(hit.start, hit.end, true);
    at = hit.end;
  }
  push(at, end, false);

  // The ellipses never go inside a marked segment.
  if (start > 0) {
    if (segments[0].match) segments.unshift({ text: '', match: false });
    segments[0].text = `…${segments[0].text}`;
  }
  if (end < text.length) {
    if (segments.at(-1)?.match) segments.push({ text: '', match: false });
    const last = segments[segments.length - 1];
    last.text = `${last.text}…`;
  }
  return segments;
}
