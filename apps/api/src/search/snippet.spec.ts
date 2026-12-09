import {
  buildLiteralSnippet,
  buildSnippet,
  LITERAL_SNIPPET_LENGTH,
  queryTerms,
  SNIPPET_LENGTH,
} from './snippet.js';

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

describe('buildLiteralSnippet', () => {
  const filler = (words: number) => Array(words).fill('lorem').join(' ');
  /** The snippet without its ellipses must be a piece of the text. */
  const expectPieceOf = (text: string, snippet: { text: string }[]) => {
    const whole = joined(snippet);
    expect(whole.length).toBeLessThanOrEqual(LITERAL_SNIPPET_LENGTH + 2);
    expect(text).toContain(whole.replace(/^…/, '').replace(/…$/, ''));
  };

  it('marks the exact characters, inside words too, in any case', () => {
    expect(buildLiteralSnippet('Tidepool notification, TIDE.', 'ti')).toEqual([
      { text: 'Ti', match: true },
      { text: 'depool no', match: false },
      { text: 'ti', match: true },
      { text: 'fica', match: false },
      { text: 'ti', match: true },
      { text: 'on, ', match: false },
      { text: 'TI', match: true },
      { text: 'DE.', match: false },
    ]);
  });

  it('does not stem or match other forms of a word', () => {
    const text = 'She walks, he walked, they are walking.';
    expect(marked(buildLiteralSnippet(text, 'walking'))).toEqual(['walking']);
    expect(marked(buildLiteralSnippet('We ran.', 'run'))).toEqual([]);
  });

  it('marks common words and punctuation like any other text', () => {
    expect(marked(buildLiteralSnippet('The end of the day.', 'the'))).toEqual([
      'The',
      'the',
    ]);
    expect(marked(buildLiteralSnippet('a.zz and b.zz', '.zz'))).toEqual([
      '.zz',
      '.zz',
    ]);
    expect(marked(buildLiteralSnippet('low tide now', 'w t'))).toEqual(['w t']);
  });

  it.each(['.*', '(', '[', '\\', '^$', '|', '?', '+'])(
    'treats %j as plain characters',
    (literal) => {
      const text = `before ${literal} after`;
      expect(marked(buildLiteralSnippet(text, literal))).toEqual([literal]);
      expect(marked(buildLiteralSnippet('before after', literal))).toEqual([]);
    },
  );

  it('puts the window around the first occurrence, deep in a long text', () => {
    const text = `${filler(60)} anemone, then ANEMONES ${filler(60)} anemone`;
    const snippet = buildLiteralSnippet(text, 'nemon');

    expect(marked(snippet)).toEqual(['nemon', 'NEMON']);
    const whole = joined(snippet);
    expect(whole.startsWith('…lorem ')).toBe(true);
    expect(whole.endsWith(' lorem…')).toBe(true);
    expect(whole.length).toBeGreaterThan(LITERAL_SNIPPET_LENGTH - 20);
    expect(whole.indexOf('nemon')).toBeGreaterThan(20);
    expectPieceOf(text, snippet);
  });

  it('shows the start of the text when asked, marking what is in it', () => {
    const text = `A tide table. ${filler(60)} tide`;
    const snippet = buildLiteralSnippet(text, 'tide', true);

    expect(marked(snippet)).toEqual(['tide']);
    expect(joined(snippet).startsWith('A tide table. lorem')).toBe(true);
    expect(joined(snippet).endsWith('lorem…')).toBe(true);
    expectPieceOf(text, snippet);

    const far = `${filler(60)} tide`;
    const unmarked = buildLiteralSnippet(far, 'tide', true);
    expect(marked(unmarked)).toEqual([]);
    expect(joined(unmarked).startsWith('lorem lorem')).toBe(true);
    expectPieceOf(far, unmarked);
  });

  it('returns the start of the text, unmarked, when nothing matches', () => {
    const text = filler(80);
    const snippet = buildLiteralSnippet(text, 'anemone');
    expect(snippet).toHaveLength(1);
    expect(snippet[0].match).toBe(false);
    expectPieceOf(text, snippet);
  });

  it('returns no segments for an empty text', () => {
    expect(buildLiteralSnippet('', 'tide')).toEqual([]);
    expect(buildLiteralSnippet('', 'tide', true)).toEqual([]);
  });

  it('keeps a literal as long as 100 characters whole in the window', () => {
    const literal = 'long words '.repeat(10).slice(0, 100);
    const text = `${filler(60)} ${literal} ${filler(60)}`;
    const snippet = buildLiteralSnippet(text, literal);
    expect(marked(snippet)).toEqual([literal]);
    expectPieceOf(text, snippet);
  });

  it('stays short in a text without any spaces', () => {
    const text = `${'海'.repeat(300)}潮${'海'.repeat(300)}`;
    const snippet = buildLiteralSnippet(text, '潮');
    expect(marked(snippet)).toEqual(['潮']);
    expect(joined(snippet).startsWith('…')).toBe(true);
    expect(joined(snippet).endsWith('…')).toBe(true);
    expectPieceOf(text, snippet);
  });

  it('does not put an ellipsis inside a marked segment', () => {
    const text = `tide${'x'.repeat(200)}tide${'y'.repeat(200)}tide`;
    const snippet = buildLiteralSnippet(`${'x'.repeat(200)}tide`, 'tide');
    expect(snippet).toEqual([
      { text: `…${'x'.repeat(40)}`, match: false },
      { text: 'tide', match: true },
    ]);
    expect(buildLiteralSnippet(text, 'tide', true).at(-1)?.match).toBe(false);
  });
});
