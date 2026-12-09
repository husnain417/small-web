import request from 'supertest';
import { createTestApp, TestApp } from '../common/test-app.js';
import { SeedService } from '../seed/seed.service.js';

interface Suggestion {
  address: string;
  title: string;
  author: { id: string; name: string };
  matchedIn: 'title' | 'address' | 'text';
  snippet: { text: string; match: boolean }[];
}
interface Body {
  query: string;
  results: Suggestion[];
  total: number;
}

const FILLER =
  'Gulls wheel over grey water while small boats rock beside old wooden posts. ';

const marked = (result: Suggestion) =>
  result.snippet.filter((segment) => segment.match).map(({ text }) => text);
const joined = (result: Suggestion) =>
  result.snippet.map((segment) => segment.text).join('');

describe('GET /suggest', () => {
  let app: TestApp;
  let mara: string;

  const suggest = async (q: string, limit?: number): Promise<Body> => {
    const response = await request(app.server)
      .get('/suggest')
      .query(limit === undefined ? { q } : { q, limit });
    expect(response.status, q).toBe(200);
    return response.body;
  };
  const addresses = async (q: string, limit?: number) =>
    (await suggest(q, limit)).results.map((result) => result.address);
  const expectRefused = async (path: string, field?: RegExp) => {
    const response = await request(app.server).get(path);
    expect(response.status, path).toBe(400);
    expect(response.body, path).toEqual({
      statusCode: 400,
      code: 'validation_failed',
      message: expect.any(String),
      details: [expect.stringMatching(field ?? /./)],
    });
  };

  beforeAll(async () => {
    app = await createTestApp('suggest');
    mara = String((await app.people.create({ name: 'mara' }))._id);
    const ines = String((await app.people.create({ name: 'ines' }))._id);
    const pages: [address: string, title: string, text: string][] = [
      // Six ways to match "kel", published out of order.
      [
        't.zz',
        'Tea',
        `${FILLER.repeat(4)}A shekel for your thoughts, a SHEKEL more for mine. ${FILLER.repeat(4)}`,
      ],
      ['markel.zz', 'Old Shop', 'Closed on Sundays.'],
      ['s.zz', 'Skeleton Coast', 'Wrecks and fog.'],
      ['kelso.zz', 'Border Town', 'Markets on Fridays.'],
      ['w.zz', 'The Kelpie', 'A horse of the loch.'],
      ['forest.zz', 'Kelp Forest', 'Fronds sway below.'],
      ['z-atlas.zz', 'Kelp Atlas', 'Maps of cold water.'],
      ['b-atlas.zz', 'Kelp Atlas', 'Maps of cold water.'],
      // "ti" starts one title and is inside one word of one body.
      ['tidepool.zz', 'Tidepool Notes', 'Pools at low water.'],
      ['post.zz', 'Letters', 'A notification arrived.'],
      [
        'meta.zz',
        'Regex',
        'Symbols a.*b (paren [bracket back\\slash ^$ pipe|pipe what? plus+ end',
      ],
      ['run.zz', 'Run', `${'a'.repeat(40)}!`],
      ['lunch.zz', 'Café Ærø', 'Lunch by the fjord.'],
    ];
    // Published through the API so the search text is made the real way.
    for (const [address, title, text] of pages) {
      await request(app.server)
        .post('/sites')
        .send({
          address,
          title,
          html: `<p>${text}</p>`,
          authorId: address === 'post.zz' ? ines : mara,
        })
        .expect(201);
    }
  });
  afterAll(() => app?.close());

  it('returns the query, the suggestions and how many sites match', async () => {
    const response = await request(app.server)
      .get('/suggest')
      .query({ q: '  ti ' })
      .expect(200);

    expect(response.body).toEqual({
      query: 'ti',
      results: [
        {
          address: 'tidepool.zz',
          title: 'Tidepool Notes',
          author: { id: mara, name: 'mara' },
          matchedIn: 'title',
          snippet: [{ text: 'Pools at low water.', match: false }],
        },
        {
          address: 'post.zz',
          title: 'Letters',
          author: { id: expect.stringMatching(/^[0-9a-f]{24}$/), name: 'ines' },
          matchedIn: 'text',
          snippet: [
            { text: 'A no', match: false },
            { text: 'ti', match: true },
            { text: 'fica', match: false },
            { text: 'ti', match: true },
            { text: 'on arrived.', match: false },
          ],
        },
      ],
      total: 2,
    });
  });

  it('finds what the word search cannot: a few letters of a word', async () => {
    const search = await request(app.server).get('/search?q=ti').expect(200);
    expect(search.body.results).toEqual([]);
    expect(await addresses('ti')).toEqual(['tidepool.zz', 'post.zz']);
    expect(await addresses('otific')).toEqual(['post.zz']);
  });

  it.each(['kel', 'KEL', 'kEl'])('does not mind case: %s', async (q) => {
    expect((await suggest(q, 10)).total).toBe(8);
  });

  it('does not mind case beyond ASCII', async () => {
    expect(await addresses('CAFÉ')).toEqual(['lunch.zz']);
    expect(await addresses('ærø')).toEqual(['lunch.zz']);
  });

  it('ranks the six ways to match, ties by title then address', async () => {
    const body = await suggest('kel', 10);

    expect(
      body.results.map((result) => [result.address, result.matchedIn]),
    ).toEqual([
      ['b-atlas.zz', 'title'], // title starts with it; same title, by address
      ['z-atlas.zz', 'title'],
      ['forest.zz', 'title'], // title starts with it; by title
      ['w.zz', 'title'], // a word in the title starts with it
      ['kelso.zz', 'address'], // address starts with it
      ['s.zz', 'title'], // title contains it
      ['markel.zz', 'address'], // address contains it
      ['t.zz', 'text'], // only the text contains it
    ]);
    expect(body.total).toBe(8);
  });

  it('returns 6 by default and the best ones first, with the true total', async () => {
    const body = await suggest('kel');
    expect(body.results.map((result) => result.address)).toEqual([
      'b-atlas.zz',
      'z-atlas.zz',
      'forest.zz',
      'w.zz',
      'kelso.zz',
      's.zz',
    ]);
    expect(body.total).toBe(8);

    expect(await addresses('kel', 1)).toEqual(['b-atlas.zz']);
    expect((await suggest('kel', 7)).results.at(-1)?.matchedIn).toBe('address');
  });

  it('counts sites past the 50 it ranks', async () => {
    const stock = Array.from({ length: 55 }, (_, n) => ({
      address: `plankton-${String(n).padStart(2, '0')}.zz`,
      title: `Drift ${String(n).padStart(2, '0')}`,
      html: '<p>drift</p>',
      text: 'drift',
      authorId: mara,
      publishedAt: new Date(0),
    }));
    await app.sites.create(stock);
    try {
      const body = await suggest('plankton', 10);
      expect(body.total).toBe(55);
      expect(body.results).toHaveLength(10);
      expect(body.results[0].address).toBe('plankton-00.zz');
      expect(body.results[9].address).toBe('plankton-09.zz');
    } finally {
      await app.sites.deleteMany({ address: /^plankton-/ });
    }
  });

  it('builds the snippet around the first occurrence and marks each one', async () => {
    const [tea] = (await suggest('ShEkEl')).results;
    const stored = await app.sites.findOne({ address: 't.zz' }).lean();

    expect(tea.matchedIn).toBe('text');
    expect(marked(tea)).toEqual(['shekel', 'SHEKEL']);
    const whole = joined(tea);
    expect(whole.startsWith('…')).toBe(true);
    expect(whole.endsWith('…')).toBe(true);
    expect(whole.length).toBeLessThanOrEqual(122);
    expect(whole.length).toBeGreaterThan(90);
    expect(stored?.text).toContain(whole.slice(1, -1));
  });

  it('shows the start of the text for a title or address match', async () => {
    const results = (await suggest('kel', 10)).results;
    const stored = await app.sites.find().lean();
    for (const result of results.slice(0, 7)) {
      const text = stored.find((site) => site.address === result.address)?.text;
      expect(joined(result), result.address).toBe(text);
      expect(marked(result), result.address).toEqual([]);
    }
    // The query is in the title and in the start of the text.
    const [water] = (await suggest('a', 10)).results.filter(
      (result) => result.address === 'b-atlas.zz',
    );
    expect(water.matchedIn).toBe('title');
    expect(marked(water)).toEqual(['a', 'a']);
    expect(joined(water)).toBe('Maps of cold water.');
  });

  it.each([
    ['a missing q', undefined],
    ['an empty q', ''],
    ['a blank q', '   '],
  ])('returns no results for %s', async (_name, q) => {
    const response = await request(app.server)
      .get('/suggest')
      .query(q === undefined ? {} : { q })
      .expect(200);
    expect(response.body).toEqual({ query: '', results: [], total: 0 });
  });

  it('returns no results, not an error, when nothing matches', async () => {
    expect(await suggest('zeppelin')).toEqual({
      query: 'zeppelin',
      results: [],
      total: 0,
    });
  });

  it('refuses a query over 100 characters, counted after trimming', async () => {
    await suggest('a'.repeat(100));
    await suggest(`  ${'a'.repeat(100)}  `);
    await expectRefused(`/suggest?q=${'a'.repeat(101)}`, /^q: /);
    await expectRefused(`/suggest?q=${'a'.repeat(5000)}`, /^q: /);
    await expectRefused('/suggest?q=a&q=b', /^q: /);
  });

  it.each(['1', '6', '10', '007'])('accepts limit=%s', async (limit) => {
    const response = await request(app.server)
      .get(`/suggest?q=kel&limit=${limit}`)
      .expect(200);
    expect(response.body.results).toHaveLength(Math.min(Number(limit), 8));
  });

  it.each([
    '0',
    '11',
    '1e1',
    '%2B5',
    '-1',
    '5.0',
    '0x5',
    '%205',
    'abc',
    '',
    '99999999999999999999999',
  ])('refuses limit=%s', async (limit) => {
    await expectRefused(`/suggest?q=kel&limit=${limit}`, /^limit: /);
  });

  it.each([
    '/suggest?q=ti&foo=1',
    '/suggest?Q=ti',
    '/suggest?q=ti&limit[]=5',
    '/suggest?q=ti&limit=5&limit=5',
    '/suggest?q=ti&cursor=x',
  ])('refuses %s', async (path) => {
    await expectRefused(path);
  });

  it.each([
    '.*',
    '(',
    '[',
    '\\',
    '^$',
    '|',
    '?',
    '+',
    'a.*b',
    '(paren [bracket',
  ])('matches %j as plain characters', async (q) => {
    const body = await suggest(q);
    expect(body.results.map((result) => result.address)).toEqual(['meta.zz']);
    expect(body.total).toBe(1);
    expect(body.results[0].matchedIn).toBe('text');
    expect(marked(body.results[0])).toEqual([q]);
  });

  it.each([
    '.',
    '.+',
    '^',
    '$',
    '^.*$',
    '[a-z]',
    '\\w',
    '\\',
    '\\\\',
    'a{40}',
    '(?i)KEL',
    '(*UCP)',
    '(',
    ')',
    '(()',
    '[[',
    '*',
    '?{',
    '/kel/i',
    '"kel"',
    "'",
    '\0',
    'kel\0',
    '%',
    '😀',
    '‮',
    '<script>',
  ])('never reads %j as a pattern and never fails', async (q) => {
    const body = await suggest(q, 10);
    // As patterns most of these match every site, or do not compile.
    const holding = (await app.sites.find().lean())
      .filter((site) =>
        `${site.title}\n${site.address}\n${site.text}`
          .toLowerCase()
          .includes(q.toLowerCase()),
      )
      .map((site) => site.address);
    expect(body.total, q).toBe(holding.length);
    expect(body.results).toHaveLength(Math.min(10, holding.length));
    for (const result of body.results) {
      expect(holding, q).toContain(result.address);
    }
  });

  it('answers fast for a query that is a slow pattern when not escaped', async () => {
    const started = performance.now();
    for (const q of ['(a+)+$', '(a|aa)+$', '(.*a){20}', '^(a+)+!']) {
      expect(await suggest(q)).toEqual({ query: q, results: [], total: 0 });
    }
    expect(performance.now() - started).toBeLessThan(1000);
  });

  it.each([
    '/suggest?q[$ne]=',
    '/suggest?q[$regex]=.*',
    '/suggest?q[$gt]=&q[$options]=i',
    '/suggest?q[]=ti',
    '/suggest?$where=1',
    '/suggest?q=ti&limit[$gt]=0',
  ])('refuses the operator shaped %s', async (path) => {
    await expectRefused(path);
  });

  it.each([
    '{"$ne":null}',
    '{"$regex":".*"}',
    '$where',
    '$ne',
    "'; return true; //",
  ])('reads %s as plain characters', async (q) => {
    expect(await suggest(q)).toEqual({ query: q, results: [], total: 0 });
  });
});

describe('GET /suggest on the seeded web', () => {
  let app: TestApp;

  const suggest = async (query: Record<string, string>): Promise<Body> => {
    const response = await request(app.server).get('/suggest').query(query);
    expect(response.status).toBe(200);
    return response.body;
  };

  beforeAll(async () => {
    app = await createTestApp('suggestseed');
    await new SeedService(app.people, app.sites, app.visits).run();
  });
  afterAll(() => app?.close());

  it('suggests Tidepool Notes first for "ti", then pages that hold the letters', async () => {
    const body = await suggest({ q: 'ti' });

    expect(body.results[0]).toMatchObject({
      address: 'tidepool.zz',
      title: 'Tidepool Notes',
      author: { name: 'mara' },
      matchedIn: 'title',
    });
    expect(body.results).toHaveLength(6);
    expect(body.total).toBeGreaterThanOrEqual(6);
    for (const result of body.results) {
      expect(result.author.id).toMatch(/^[0-9a-f]{24}$/);
      expect(result.author.name).not.toBe('');
      const site = await app.sites.findOne({ address: result.address }).lean();
      expect(site?.text).toContain(joined(result).replace(/^…|…$/g, ''));
      if (result.matchedIn === 'text') {
        expect(marked(result).length).toBeGreaterThan(0);
      }
      for (const mark of marked(result)) expect(mark.toLowerCase()).toBe('ti');
    }
  });

  it('suggests the pages about the tide for "tide", three when asked for three', async () => {
    const body = await suggest({ q: 'tide', limit: '3' });

    expect(body.results).toHaveLength(3);
    expect(body.total).toBeGreaterThan(3);
    expect(body.results[0].address).toBe('tidepool.zz');
    for (const result of body.results.slice(1)) {
      expect(result.matchedIn).toBe('text');
      expect(marked(result).map((mark) => mark.toLowerCase())).toContain(
        'tide',
      );
    }
  });

  it('suggests the salt marsh first for "mar"', async () => {
    const body = await suggest({ q: 'mar' });
    expect(body.results[0]).toMatchObject({
      address: 'saltmarsh.zz',
      matchedIn: 'title',
    });
  });

  it('suggests every site for ".zz", by title, as an address match', async () => {
    const body = await suggest({ q: '.zz', limit: '10' });
    const sites = await app.sites.find().sort({ title: 1 }).lean();

    expect(body.total).toBe(sites.length);
    expect(body.results.map((result) => result.title)).toEqual(
      sites.slice(0, 10).map((site) => site.title),
    );
    for (const result of body.results) expect(result.matchedIn).toBe('address');
  });
});
