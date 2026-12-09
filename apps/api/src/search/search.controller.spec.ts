import request from 'supertest';
import { createTestApp, TestApp } from '../common/test-app.js';

interface Result {
  address: string;
  title: string;
  snippet: { text: string; match: boolean }[];
  score: number;
}

describe('GET /search', () => {
  let app: TestApp;

  const search = async (q: string): Promise<Result[]> => {
    const response = await request(app.server)
      .get('/search')
      .query({ q })
      .expect(200);
    return response.body.results;
  };
  const addresses = async (q: string) =>
    (await search(q)).map((result) => result.address);
  const marked = (result: Result) =>
    result.snippet
      .filter((segment) => segment.match)
      .map((segment) => segment.text);

  beforeAll(async () => {
    app = await createTestApp('search');
    const author = await app.people.create({ name: 'mara' });
    const pages = [
      {
        address: 'lighthouse.zz',
        title: 'Lighthouse Keeping',
        html: '<p>Notes on lamps, lenses and fog signals.</p>',
      },
      {
        address: 'walks.zz',
        title: 'Coast Walks',
        html: `<style>p { color: teal }</style><p>${'The path climbs gently. '.repeat(20)}Past the old lighthouse the walkers stop for tea.</p>`,
      },
      {
        address: 'kelp-b.zz',
        title: 'Seaweed Diary',
        html: '<p>Kelp grows fast in cold water.</p>',
      },
      {
        address: 'kelp-a.zz',
        title: 'Seaweed Diary',
        html: '<p>Kelp grows fast in cold water.</p>',
      },
      {
        address: 'crabs.zz',
        title: 'Crab Census',
        html: '<p>Shore crabs hide under kelp at low water. No teal here.</p>',
      },
    ];
    // Published through the API so the search text is made the real way.
    for (const page of pages) {
      await request(app.server)
        .post('/sites')
        .send({ ...page, authorId: String(author._id) })
        .expect(201);
    }
  });
  afterAll(() => app?.close());

  it('returns the query and the matching sites', async () => {
    const response = await request(app.server)
      .get('/search')
      .query({ q: '  census ' })
      .expect(200);

    expect(response.body).toEqual({
      query: 'census',
      results: [
        {
          address: 'crabs.zz',
          title: 'Crab Census',
          snippet: [
            {
              text: 'Shore crabs hide under kelp at low water. No teal here.',
              match: false,
            },
          ],
          score: expect.any(Number),
        },
      ],
    });
  });

  it('ranks a title match above a body match', async () => {
    const results = await search('lighthouse');

    expect(results.map((result) => result.address)).toEqual([
      'lighthouse.zz',
      'walks.zz',
    ]);
    expect(results[0].score).toBeGreaterThan(results[1].score);
  });

  it('shows the start of the text, unmarked, when only the title matched', async () => {
    const [titleHit] = await search('lighthouse');
    expect(titleHit.snippet).toEqual([
      { text: 'Notes on lamps, lenses and fog signals.', match: false },
    ]);
  });

  it('builds the snippet around the match, deep in a long page', async () => {
    const [, bodyHit] = await search('lighthouse');

    expect(marked(bodyHit)).toEqual(['lighthouse']);
    const whole = bodyHit.snippet.map((segment) => segment.text).join('');
    expect(whole.startsWith('…')).toBe(true);
    expect(whole).toContain('Past the old lighthouse the walkers stop');
    expect(whole.length).toBeLessThan(170);
  });

  it('finds and marks other forms of a word', async () => {
    const results = await search('walking');
    expect(results.map((result) => result.address)).toEqual(['walks.zz']);
    expect(marked(results[0])).toEqual(['walkers']);

    const [crabs] = await search('hiding crab');
    expect(crabs.address).toBe('crabs.zz');
    expect(marked(crabs)).toEqual(['crabs', 'hide']);
  });

  it('breaks ties by address', async () => {
    const results = await search('seaweed');
    expect(results.map((result) => result.address)).toEqual([
      'kelp-a.zz',
      'kelp-b.zz',
    ]);
    expect(results[0].score).toBe(results[1].score);
  });

  it('matches any of the words', async () => {
    expect((await addresses('lenses census')).sort()).toEqual([
      'crabs.zz',
      'lighthouse.zz',
    ]);
  });

  it('does not search style rules', async () => {
    expect(await addresses('teal')).toEqual(['crabs.zz']);
  });

  it.each([
    ['a missing q', undefined],
    ['an empty q', ''],
    ['a blank q', '   '],
    ['punctuation only', '"-"'],
  ])('returns no results for %s', async (_name, q) => {
    const response = await request(app.server)
      .get('/search')
      .query(q === undefined ? {} : { q })
      .expect(200);
    expect(response.body).toEqual({ query: (q ?? '').trim(), results: [] });
  });

  it('returns no results, not an error, when nothing matches', async () => {
    expect(await search('zeppelin')).toEqual([]);
  });

  it('treats a leading hyphen as part of a plain word, not as "exclude"', async () => {
    // With $text operators passed through, "-kelp" would remove crabs.zz.
    expect(await addresses('census -kelp')).toContain('crabs.zz');
    expect((await addresses('-census')).sort()).toEqual(['crabs.zz']);
  });

  it('treats quotes as plain words, not as an exact phrase', async () => {
    // As a phrase, "water kelp" appears nowhere.
    expect((await addresses('"water kelp"')).sort()).toEqual([
      'crabs.zz',
      'kelp-a.zz',
      'kelp-b.zz',
    ]);
    // An unbalanced quote is fine too.
    expect(await addresses('"census')).toEqual(['crabs.zz']);
  });

  it('refuses a query over 200 characters', async () => {
    await request(app.server)
      .get('/search')
      .query({ q: 'a'.repeat(200) })
      .expect(200);
    const response = await request(app.server)
      .get('/search')
      .query({ q: 'a'.repeat(201) })
      .expect(400);
    expect(response.body).toMatchObject({
      statusCode: 400,
      code: 'validation_failed',
      details: [expect.stringMatching(/^q: /)],
    });
  });

  it('refuses q given twice', async () => {
    const response = await request(app.server)
      .get('/search?q=a&q=b')
      .expect(400);
    expect(response.body).toMatchObject({ code: 'validation_failed' });
  });

  it('returns at most 20 results', async () => {
    const author = await app.people.findOne().lean();
    await app.sites.create(
      Array.from({ length: 25 }, (_, n) => ({
        address: `plankton-${String(n).padStart(2, '0')}.zz`,
        title: 'Plankton',
        html: '<p>drift</p>',
        text: 'drift',
        authorId: author?._id,
        publishedAt: new Date(0),
      })),
    );

    const results = await search('plankton');

    expect(results).toHaveLength(20);
    expect(results[0].address).toBe('plankton-00.zz');
    expect(results[19].address).toBe('plankton-19.zz');
  });
});
