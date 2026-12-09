import request from 'supertest';
import { createTestApp, TestApp } from '../../src/common/test-app.js';

interface Segment {
  text: string;
  match: boolean;
}
interface Result {
  address: string;
  title: string;
  snippet: Segment[];
  score: number;
}

const FILLER =
  'Gulls wheel over grey water while small boats rock gently beside old wooden posts. ';

describe('search', () => {
  let app: TestApp;
  let mara: string;

  const publish = async (address: string, title: string, html: string) => {
    const response = await request(app.server)
      .post('/sites')
      .send({ address, title, html, authorId: mara });
    expect(response.status, address).toBe(201);
  };
  const search = async (q: string): Promise<Result[]> => {
    const response = await request(app.server).get('/search').query({ q });
    expect(response.status, q).toBe(200);
    expect(response.body.query).toBe(q.trim());
    return response.body.results as Result[];
  };
  const addresses = async (q: string) =>
    (await search(q)).map((result) => result.address);
  const marked = (result: Result | undefined) =>
    (result?.snippet ?? [])
      .filter((segment) => segment.match)
      .map((segment) => segment.text.toLowerCase());

  beforeAll(async () => {
    app = await createTestApp('acceptancesearch');
    mara = String((await app.people.create({ name: 'mara' }))._id);

    await publish('harbour.zz', 'Harbour Diary', `<p>${FILLER.repeat(6)}At dusk a cormorant dried its wings on the breakwater.</p>`);
    await publish('lantern-title.zz', 'Lantern', '<p>Nothing on this page repeats its heading.</p>');
    await publish('lantern-body.zz', 'Evening Walks', `<p>${'lantern '.repeat(60)}</p>`);
    await publish('both.zz', 'Jars', '<p>Kimchi and sauerkraut share one shelf.</p>');
    await publish('kimchi.zz', 'Cabbage', '<p>Only kimchi is mentioned here, among other words of no interest.</p>');
    await publish('sauerkraut.zz', 'Crocks', '<p>Only sauerkraut is mentioned here, among other words of no interest.</p>');
    await publish('story.zz', 'Shelf', '<p>She told one story about a single city by the river.</p>');
    await publish('markup.zz', 'Plain', '<style>.wombat { color: red } #quokka::after { content: "numbat" }</style><div class="giraffe" id="okapi" title="narwhal" lang="en"><p style="color: fuchsia">Visible words only. <a href="http://zebra.example/pangolin" rel="echidna">here</a> <img src="http://x.example/axolotl.png" alt="ocelot"></p></div>');
    await publish('escaped.zz', 'Escaped', '<p>To make text bold write &lt;b&gt;heron&lt;/b&gt; &amp; close it.</p>');
    await publish('clock.zz', 'Timetable', "<p>The ferry leaves at nine o'clock from the rock'n'roll pier.</p>");
    await publish('code.zz', 'Variables', '<p>Rename snake_case_name before the merge.</p>');
    await publish('dropcap.zz', 'Fable', '<p><span class="cap">O</span>ystercatchers gathered; it was un<em>believ</em>able.</p>');
    await publish('run.zz', 'Exercise', `<p>${FILLER.repeat(4)}Every morning I run along the shore and then I swim.</p>`);
    await publish('thetide.zz', 'Notes', `<p>The path begins here. ${FILLER.repeat(5)}At last we reached the edge of the tide.</p>`);
    await publish('accent.zz', 'Lunch', '<p>We ate at the café near the fjord in Ærø.</p>');
    await publish('numbers.zz', 'Almanac', '<p>The storm of 1987 took 42 boats.</p>');
  });
  afterAll(() => app?.close());

  describe('finding', () => {
    it('finds a word that is only in the body, far from the title', async () => {
      const results = await search('cormorant');
      expect(results.map((result) => result.address)).toEqual(['harbour.zz']);
      expect(marked(results[0])).toEqual(['cormorant']);
    });

    it('is not sensitive to the case of the query', async () => {
      expect(await addresses('CORMORANT')).toEqual(['harbour.zz']);
      expect(await addresses('cOrMoRaNt')).toEqual(['harbour.zz']);
    });

    it('ranks a single title match above a body that repeats the word 60 times', async () => {
      const results = await search('lantern');
      expect(results.map((result) => result.address)).toEqual([
        'lantern-title.zz',
        'lantern-body.zz',
      ]);
      expect(results[0].score).toBeGreaterThan(results[1].score);
    });

    it('ranks a page with both words of a two word query above pages with one, and then by address', async () => {
      expect(await addresses('kimchi sauerkraut')).toEqual([
        'both.zz',
        'kimchi.zz',
        'sauerkraut.zz',
      ]);
      expect(await addresses('sauerkraut kimchi')).toEqual([
        'both.zz',
        'kimchi.zz',
        'sauerkraut.zz',
      ]);
    });

    it('gives the same order every time', async () => {
      const first = await search('only mentioned interest words');
      for (let run = 0; run < 5; run++) {
        expect(await search('only mentioned interest words')).toEqual(first);
      }
    });

    it('finds plural for singular and singular for plural, and marks the word', async () => {
      const stories = await search('stories');
      expect(stories.map((result) => result.address)).toEqual(['story.zz']);
      expect(marked(stories[0])).toEqual(['story']);
      const cities = await search('cities');
      expect(cities.map((result) => result.address)).toEqual(['story.zz']);
      expect(marked(cities[0])).toEqual(['city']);
      expect(await addresses('boat')).toContain('numbers.zz');
    });

    it('finds numbers', async () => {
      expect(await addresses('1987')).toEqual(['numbers.zz']);
      expect(await addresses('42')).toEqual(['numbers.zz']);
    });

    it('finds accented words with and without the accent', async () => {
      expect(await addresses('café')).toEqual(['accent.zz']);
      expect(await addresses('cafe')).toEqual(['accent.zz']);
    });

    it.each([
      ['the'],
      ['and of the'],
      ['a an the is are was'],
      ['THE'],
    ])('answers the stop word only query %j with 200 and no results', async (q) => {
      expect(await search(q)).toEqual([]);
    });

    it.each([
      ['.*'],
      ['^$'],
      ['(((('],
      ['[a-z'],
      ['\\'],
      ['\\\\\\'],
      ['?+*{}|'],
      ['"'],
      ['"""'],
      ['-'],
      ['--- "" ---'],
      ["'"],
      ['$'],
      ['%'],
      ['\u0000'],
      ['…'],
      ['🌊'],
    ])('answers the punctuation only query %j with 200 and no results', async (q) => {
      expect(await search(q)).toEqual([]);
    });

    it.each([
      ['corm.*'],
      ['c.rmorant'],
      ['cormoran'],
      ['^cormoran$'],
      ['$where'],
      ['{"$ne":null}'],
      ['$where $search $regex'],
    ])('treats %j as words, not as a pattern or an operator', async (q) => {
      expect(await addresses(q)).toEqual([]);
    });

    it('treats operator characters as separators: -word does not exclude and quotes do not make a phrase', async () => {
      expect(await addresses('kimchi -sauerkraut')).toEqual([
        'both.zz',
        'kimchi.zz',
        'sauerkraut.zz',
      ]);
      expect(await addresses('"sauerkraut kimchi"')).toEqual([
        'both.zz',
        'kimchi.zz',
        'sauerkraut.zz',
      ]);
    });

    it('accepts a query of exactly 200 characters', async () => {
      const q = `cormorant ${'x'.repeat(190)}`;
      expect(q).toHaveLength(200);
      expect(await addresses(q)).toEqual(['harbour.zz']);
    });

    it.each([
      ['q[$ne]='],
      ['q[$gt]=&q[$lt]=z'],
      ['q[]=cormorant'],
      ['q[$regex]=.*'],
      ['q=%7B%22%24ne%22%3Anull%7D'],
    ])('returns nothing, or a 400, for the operator shaped query %s', async (query) => {
      const response = await request(app.server).get(`/search?${query}`);
      expect([200, 400]).toContain(response.status);
      if (response.status === 200) expect(response.body.results).toEqual([]);
    });
  });

  describe('what is searched', () => {
    it.each([
      ['a tag name', 'div'],
      ['another tag name', 'img'],
      ['the word style', 'style'],
      ['a class', 'giraffe'],
      ['an id', 'okapi'],
      ['a title attribute', 'narwhal'],
      ['a CSS selector', 'wombat'],
      ['a CSS id selector', 'quokka'],
      ['a CSS string', 'numbat'],
      ['a CSS value', 'fuchsia'],
      ['a link host', 'zebra'],
      ['a link path', 'pangolin'],
      ['a rel value', 'echidna'],
      ['an image file name', 'axolotl'],
      ['an attribute name', 'href'],
    ])('does not match %s (%s)', async (_name, q) => {
      expect(await addresses(q)).toEqual([]);
    });

    it('matches the visible words of the same page', async () => {
      expect(await addresses('visible')).toEqual(['markup.zz']);
    });

    it('finds a word the author wrote inside escaped angle brackets and returns it as plain text', async () => {
      const results = await search('heron');
      expect(results.map((result) => result.address)).toEqual(['escaped.zz']);
      const joined = results[0].snippet.map((segment) => segment.text).join('');
      expect(joined).toBe('To make text bold write <b>heron</b> & close it.');
    });

    it("finds a word with an apostrophe when it is typed as written (o'clock)", async () => {
      expect(await addresses("o'clock")).toContain('clock.zz');
    });

    it('finds a word with underscores when it is typed as written (snake_case_name)', async () => {
      expect(await addresses('snake_case_name')).toContain('code.zz');
    });

    it('finds a word whose first letter is wrapped in a span (drop cap): the page reads "Oystercatchers"', async () => {
      expect(await addresses('oystercatchers')).toEqual(['dropcap.zz']);
    });

    it('finds a word with emphasis inside it: the page reads "unbelievable"', async () => {
      expect(await addresses('unbelievable')).toEqual(['dropcap.zz']);
    });
  });

  describe('snippets', () => {
    const queries = [
      'cormorant', 'lantern', 'kimchi sauerkraut', 'gulls boats', 'harbour',
      'only', 'story city', 'visible', 'heron', 'tide', 'the tide', 'run',
      'running', 'café', 'storm 1987', 'posts', 'x cormorant', 'water wooden',
    ];

    it('are segments of the stored text, in order, never markup, about 160 characters', async () => {
      const texts = new Map(
        (await app.sites.find().lean()).map((site) => [site.address, site.text]),
      );
      let checked = 0;
      for (const q of queries) {
        for (const result of await search(q)) {
          const text = texts.get(result.address) ?? '';
          const joined = result.snippet.map((segment) => segment.text).join('');
          const core = joined.replace(/^…/, '').replace(/…$/, '');
          expect(text.includes(core), `${q} @ ${result.address}: ${joined}`).toBe(true);
          if (!joined.startsWith('…')) expect(text.startsWith(core)).toBe(true);
          if (!joined.endsWith('…')) expect(text.endsWith(core)).toBe(true);
          expect(joined.length).toBeLessThanOrEqual(162);
          if (result.address !== 'escaped.zz') expect(joined).not.toMatch(/[<>{}]/);
          for (const segment of result.snippet) {
            expect(Object.keys(segment).sort()).toEqual(['match', 'text']);
            expect(typeof segment.match).toBe('boolean');
            if (segment.match) expect(segment.text).toMatch(/^[\p{L}\p{N}]+$/u);
          }
          expect(Object.keys(result).sort()).toEqual(['address', 'score', 'snippet', 'title']);
          checked++;
        }
      }
      expect(checked).toBeGreaterThan(15);
    });

    it('show the start of the text unmarked when only the title matched', async () => {
      const results = await search('diary');
      expect(results[0].address).toBe('harbour.zz');
      expect(marked(results[0])).toEqual([]);
      expect(results[0].snippet[0].text.startsWith('Gulls wheel')).toBe(true);
    });

    it('mark the word the index matched when the query is another form of it: "running" must mark "run"', async () => {
      const results = await search('running');
      expect(results.map((result) => result.address)).toEqual(['run.zz']);
      expect(marked(results[0])).toContain('run');
    });

    it('mark the word the index matched when the query is another form of it: "swimming" must mark "swim"', async () => {
      const results = await search('swimming');
      expect(results.map((result) => result.address)).toEqual(['run.zz']);
      expect(marked(results[0])).toContain('swim');
    });

    it('show the word that made the page match, not a stop word the index ignored: "the tide" must show "tide"', async () => {
      const results = await search('the tide');
      const result = results.find((r) => r.address === 'thetide.zz');
      expect(result).toBeDefined();
      expect(marked(result)).toContain('tide');
      expect(marked(result)).not.toContain('the');
    });
  });
});
