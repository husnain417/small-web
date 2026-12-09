import { buildSnippet, queryTerms, SNIPPET_LENGTH } from './snippet.js';

const joined = (segments: { text: string }[]) =>
  segments.map((segment) => segment.text).join('');
const marked = (segments: { text: string; match: boolean }[]) =>
  segments.filter((segment) => segment.match).map((segment) => segment.text);

describe('queryTerms', () => {
  it('keeps only the words, lowercased and without repeats', () => {
    expect(queryTerms('  Low TIDE low ')).toEqual(['low', 'tide']);
  });

  it('drops $text operators: quotes and leading hyphens', () => {
    expect(queryTerms('"sea glass" -crab')).toEqual(['sea', 'glass', 'crab']);
  });

  it('keeps apostrophes and underscores that are inside a word', () => {
    expect(queryTerms("o'clock 'quoted' snake_case_name")).toEqual([
      "o'clock",
      'quoted',
      'snake_case_name',
    ]);
  });

  it('keeps underscores at the start and end of a word, as the index does', () => {
    expect(queryTerms('_private __dunder__ _ __')).toEqual([
      '_private',
      '__dunder__',
    ]);
  });

  it('gives nothing for punctuation only', () => {
    expect(queryTerms(' "-" ')).toEqual([]);
  });
});

describe('buildSnippet', () => {
  const filler = (words: number) => Array(words).fill('lorem').join(' ');

  it('returns a short text whole, with the matching word marked', () => {
    expect(buildSnippet('The tide went out.', ['tide'])).toEqual([
      { text: 'The ', match: false },
      { text: 'tide', match: true },
      { text: ' went out.', match: false },
    ]);
  });

  it('marks other forms of the word, as the stemming index matches them', () => {
    const text = 'She walks, he walked, they are walking by the wall.';
    expect(marked(buildSnippet(text, ['walking']))).toEqual([
      'walks',
      'walked',
      'walking',
    ]);
    expect(marked(buildSnippet('Tides and Tide.', ['tide']))).toEqual([
      'Tides',
      'Tide',
    ]);
  });

  it('does not mark a longer word that merely starts the same', () => {
    expect(marked(buildSnippet('seaweed by the sea', ['sea']))).toEqual([
      'sea',
    ]);
  });

  it('centres a window on the first match and cuts at word boundaries', () => {
    const text = `${filler(60)} anemone ${filler(60)}`;
    const snippet = buildSnippet(text, ['anemone']);

    expect(marked(snippet)).toEqual(['anemone']);
    const whole = joined(snippet);
    expect(whole.startsWith('…lorem ')).toBe(true);
    expect(whole.endsWith(' lorem…')).toBe(true);
    expect(whole.length).toBeLessThanOrEqual(SNIPPET_LENGTH + 2);
    expect(whole.length).toBeGreaterThan(SNIPPET_LENGTH - 20);
    // Text before the match, so the reader sees it in context.
    expect(whole.indexOf('anemone')).toBeGreaterThan(30);
  });

  it('marks every term inside the window', () => {
    const snippet = buildSnippet('red crab, green crab, blue shrimp', [
      'crab',
      'shrimp',
    ]);
    expect(marked(snippet)).toEqual(['crab', 'crab', 'shrimp']);
    expect(joined(snippet)).toBe('red crab, green crab, blue shrimp');
  });

  it('returns the start of the text, unmarked, when nothing matches', () => {
    const text = filler(80);
    const snippet = buildSnippet(text, ['anemone']);

    expect(snippet).toHaveLength(1);
    expect(snippet[0].match).toBe(false);
    expect(snippet[0].text.startsWith('lorem lorem')).toBe(true);
    expect(snippet[0].text.endsWith('lorem…')).toBe(true);
    expect(snippet[0].text.length).toBeLessThanOrEqual(SNIPPET_LENGTH + 1);
  });

  it('returns no segments for an empty text', () => {
    expect(buildSnippet('', ['tide'])).toEqual([]);
  });

  it('keeps a match inside a very long unbroken word', () => {
    const text = `${'x'.repeat(300)} tide ${'y'.repeat(300)}`;
    expect(marked(buildSnippet(text, ['tide']))).toEqual(['tide']);
  });

  it('does not centre on or mark a word the index ignores', () => {
    const text = `The path begins here. ${filler(60)} At last the tide turned.`;
    const snippet = buildSnippet(text, ['the', 'tide']);
    expect(marked(snippet)).toEqual(['tide']);
    expect(joined(snippet)).toContain('At last the tide turned.');
  });

  it.each(['can', 'just', 'now', 'will'])(
    'marks "%s": the index searches it',
    (word) => {
      expect(marked(buildSnippet(`Yes we ${word} do it.`, [word]))).toEqual([
        word,
      ]);
    },
  );

  it('does not mark a contraction the index ignores', () => {
    expect(marked(buildSnippet("We don't know.", ["don't", 'know']))).toEqual([
      'know',
    ]);
  });

  it('marks nothing when the query is only ignored words', () => {
    expect(marked(buildSnippet('The end of it.', ['the', 'of']))).toEqual([]);
  });

  it('marks a word whose last letter the other form doubles', () => {
    expect(marked(buildSnippet('I run and then I swim.', ['running']))).toEqual(
      ['run'],
    );
    expect(
      marked(buildSnippet('I run and then I swim.', ['swimming'])),
    ).toEqual(['swim']);
    expect(marked(buildSnippet('She was running.', ['run']))).toEqual([
      'running',
    ]);
    expect(marked(buildSnippet('It stopped.', ['stop']))).toEqual(['stopped']);
  });

  it('treats a word with an apostrophe or underscore as one word', () => {
    const text = "At nine o'clock rename snake_case_name by the clock.";
    expect(marked(buildSnippet(text, ["o'clock"]))).toEqual(["o'clock"]);
    expect(marked(buildSnippet(text, ['snake_case_name']))).toEqual([
      'snake_case_name',
    ]);
    expect(marked(buildSnippet(text, ['clock']))).toEqual(['clock']);
  });

  it('marks an accented word for a query without the accent, and back', () => {
    expect(marked(buildSnippet('At the café.', ['cafe']))).toEqual(['café']);
    expect(marked(buildSnippet('At the cafe.', ['café']))).toEqual(['cafe']);
  });
});
