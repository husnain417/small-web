import request from 'supertest';
import { isValidAddress, normalizeAddress } from '../../src/common/address.js';
import { createTestApp, TestApp } from '../../src/common/test-app.js';

interface Segment {
  text: string;
  match: boolean;
}
interface Result {
  address: string;
  snippet: Segment[];
}

/** Small deterministic generator, so the property checks are repeatable. */
function generator(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

describe('QA retest after the fixes', () => {
  let app: TestApp;
  let mara: string;

  const r = () => request(app.server);
  const publish = (overrides: Record<string, unknown>) =>
    r()
      .post('/sites')
      .send({ address: 'x.zz', title: 'T', html: '<p>hi</p>', authorId: mara, ...overrides });
  const search = async (q: string): Promise<Result[]> => {
    const response = await r().get('/search').query({ q });
    expect(response.status, q).toBe(200);
    return response.body.results as Result[];
  };
  const marked = (result: Result | undefined) =>
    (result?.snippet ?? []).filter((s) => s.match).map((s) => s.text.toLowerCase());

  beforeAll(async () => {
    app = await createTestApp('qaretest');
    mara = String((await app.people.create({ name: 'mara' }))._id);
  });
  afterAll(() => app?.close());

  describe('D7: the normaliser', () => {
    const pieces = [
      'http://', 'https://', 'HTTP://', 'ftp://', 'a://', '://', ':', '/', '//', ' ', '\t', '\n',
      'tidepool.zz', 'Tide', '.', 'zz', '-', 'x', '\u00a0', '\u0000', 'İ', 'ß', '?q=1', '#f', '%2F', 'é',
    ];

    it('gives the same result when applied twice, over 5000 generated inputs', () => {
      const next = generator(42);
      const failures: string[] = [];
      for (let index = 0; index < 5000; index++) {
        const length = 1 + Math.floor(next() * 9);
        let input = '';
        for (let part = 0; part < length; part++) {
          input += pieces[Math.floor(next() * pieces.length)];
        }
        const once = normalizeAddress(input);
        if (normalizeAddress(once) !== once) failures.push(JSON.stringify(input));
        if (once !== once.trim() || once.endsWith('/') || once !== once.toLowerCase()) {
          failures.push(`not clean: ${JSON.stringify(input)} -> ${JSON.stringify(once)}`);
        }
      }
      expect(failures.slice(0, 5)).toEqual([]);
    });

    it('never turns an input into a valid address unless it is the same address in another spelling', () => {
      const next = generator(7);
      for (let index = 0; index < 3000; index++) {
        const length = 1 + Math.floor(next() * 6);
        let input = '';
        for (let part = 0; part < length; part++) {
          input += pieces[Math.floor(next() * pieces.length)];
        }
        const once = normalizeAddress(input);
        if (isValidAddress(once)) expect(input.toLowerCase()).toContain(once);
      }
    });

    it.each([
      ['http://http://tidepool.zz'],
      ['tidepool.zz/ /'],
      ['tidepool.zz/\t/'],
      [' / / / tidepool.zz / / / '],
      ['http:// tidepool.zz'],
      ['http://x://'],
      ['HTTPS://HTTP://'],
    ])('stores a visit to %j in a form that normalising leaves alone', async (address) => {
      const response = await r().post('/visits').send({ personId: mara, address, via: 'typed' });
      expect([201, 400]).toContain(response.status);
      if (response.status === 201) {
        expect(normalizeAddress(response.body.address)).toBe(response.body.address);
      }
    });

    it('publish and visits agree on the 253 limit: a scheme and slashes around a 253 character address pass on both, 254 fails on both', async () => {
      const ok = `${'a'.repeat(63)}.${'b'.repeat(63)}.${'c'.repeat(63)}.${'d'.repeat(61)}`;
      const over = `${ok}e`;
      const wrap = (address: string) => `  HTTPS://${address}///  `;
      const published = await publish({ address: wrap(ok) });
      expect(published.status).toBe(201);
      const visited = await r().post('/visits').send({ personId: mara, address: wrap(ok), via: 'typed' });
      expect(visited.status).toBe(201);
      expect(visited.body.address).toBe(published.body.address);
      const history = await r().get('/visits').query({ personId: mara, limit: '1' });
      expect(history.body.items[0]).toMatchObject({ address: ok, exists: true });
      expect((await publish({ address: wrap(over) })).body.code).toBe('invalid_address');
      const visitOver = await r().post('/visits').send({ personId: mara, address: wrap(over), via: 'typed' });
      expect(visitOver.status).toBe(400);
      expect(visitOver.body.code).toBe('validation_failed');
    });

    it('answers a far too long address on publish with invalid_address and a short body', async () => {
      const response = await publish({ address: `${'a'.repeat(5000)}.zz` });
      expect(response.status).toBe(400);
      expect(response.body.code).toBe('invalid_address');
    });

    it('normalises a 20 000 character address of slashes in well under half a second (it now accepts addresses of any length, up to the 1 MB body)', () => {
      const started = performance.now();
      normalizeAddress(`${'/'.repeat(20_000)}x`);
      normalizeAddress('/ '.repeat(10_000));
      expect(performance.now() - started).toBeLessThan(500);
    });

    it('answers POST /visits with a 30 000 character address of slashes within a second, so one request cannot stall the server', async () => {
      const started = performance.now();
      const response = await r()
        .post('/visits')
        .send({ personId: mara, address: `${'/'.repeat(30_000)}x`, via: 'typed' });
      expect(response.status).toBe(400);
      expect(performance.now() - started).toBeLessThan(1000);
    });
  });

  describe('D6: strict cursors still round trip', () => {
    it('walks a 137 visit history with every genuine nextCursor, at several page sizes, with ties, and every cursor is plain base64url', async () => {
      const person = String((await app.people.create({ name: 'walker' }))._id);
      await app.visits.create(
        Array.from({ length: 137 }, (_, index) => ({
          personId: person,
          address: `w${index}.zz`,
          // Groups of five share an instant; a few are before 1970 and far in the future.
          at: new Date(
            index < 5 ? 0 : index < 10 ? 999 : index > 130 ? 99_999_999_999_999 : Date.UTC(2026, 0, 1) + Math.floor(index / 5) * 1000,
          ),
          via: 'link' as const,
        })),
      );
      for (const limit of [1, 7, 50, 100]) {
        const seen: string[] = [];
        let cursor: string | null = null;
        let pages = 0;
        do {
          const response = await r()
            .get('/visits')
            .query({ personId: person, limit: String(limit), ...(cursor ? { cursor } : {}) });
          expect(response.status, `limit ${limit} page ${pages}`).toBe(200);
          seen.push(...(response.body.items as { id: string }[]).map((item) => item.id));
          cursor = response.body.nextCursor as string | null;
          if (cursor) expect(cursor).toMatch(/^[A-Za-z0-9_-]+$/);
          pages++;
        } while (cursor && pages < 200);
        expect(seen).toHaveLength(137);
        expect(new Set(seen).size).toBe(137);
        expect(pages).toBe(Math.ceil(137 / limit));
      }
    });

    it.each([
      ['a trailing newline', (c: string) => `${c}\n`],
      ['a leading space', (c: string) => ` ${c}`],
      ['standard base64 padding', (c: string) => `${c}=`],
      ['a leading zero in the time', (c: string) => Buffer.from(`0${Buffer.from(c, 'base64url').toString()}`).toString('base64url')],
      ['standard base64 alphabet', (c: string) => Buffer.from(Buffer.from(c, 'base64url').toString()).toString('base64') + '+/'],
    ])('refuses a genuine cursor with %s', async (_name, tamper) => {
      const person = String((await app.people.create({ name: `c${Math.random()}` }))._id);
      await app.visits.create(
        [1, 2, 3].map((n) => ({ personId: person, address: `c${n}.zz`, at: new Date(n * 1000), via: 'typed' as const })),
      );
      const first = await r().get('/visits').query({ personId: person, limit: '1' });
      const response = await r()
        .get('/visits')
        .query({ personId: person, cursor: tamper(first.body.nextCursor as string) });
      expect(response.status).toBe(400);
      expect(response.body.code).toBe('invalid_cursor');
    });
  });

  describe('limit and unknown parameters', () => {
    it.each([['1'], ['5'], ['100'], ['007'], ['050']])('accepts limit %s', async (limit) => {
      const response = await r().get(`/visits?personId=${mara}&limit=${limit}`);
      expect(response.status).toBe(200);
      expect(response.body.items.length).toBeLessThanOrEqual(Number(limit));
    });

    it.each([
      ['1e1'], ['0x10'], ['%2B5'], ['%205'], ['5%20'], ['5.0'], ['5.'], ['-5'], ['0'], ['000'], ['101'], ['1_0'], ['1,0'],
      ['%D9%A5'], ['%EF%BC%95'], ['5%00'], ['5%0A'], [''], ['NaN'], ['true'], ['9'.repeat(400)], ['0b11'], ['1n'],
    ])('refuses limit=%s with validation_failed on limit', async (limit) => {
      const response = await r().get(`/visits?personId=${mara}&limit=${limit}`);
      expect(response.status).toBe(400);
      expect(response.body.code).toBe('validation_failed');
      for (const detail of response.body.details as string[]) expect(detail).toMatch(/^limit: /);
    });

    it.each([
      ['limit[]=5'], ['limit[0]=5'], ['foo=bar'], ['Limit=5'], ['personid=x'], ['cursor[]=a'], ['%00=1'], ['via=typed'], ['address=a.zz'],
    ])('GET /visits refuses the unknown parameter %s instead of ignoring it', async (extra) => {
      const response = await r().get(`/visits?personId=${mara}&${extra}`);
      expect(response.status).toBe(400);
      expect(response.body.code).toBe('validation_failed');
      expect(response.body).not.toHaveProperty('items');
    });

    it('every GET endpoint refuses unknown parameters, so a misspelt one is an error and not a silent empty result', async () => {
      expect((await r().get('/sites?foo=bar')).status).toBe(400);
      expect((await r().get('/people?foo=bar')).status).toBe(400);
      expect((await r().get('/search?q=hi&foo=bar')).status).toBe(400);
      const misspelt = await r().get('/search?Q=hi');
      expect(misspelt.status).toBe(400);
      expect(misspelt.body.code).toBe('validation_failed');
    });
  });

  describe('GET /people order', () => {
    it('sorts names without regard to case, with a stable order for names that differ only by case', async () => {
      const names = ['zoe', 'Adam', 'adam', 'ADAM', 'Émile', 'bea', 'Bea2', 'Zed', '10', '9', '_under'];
      await app.people.create(names.map((name) => ({ name: `ord-${name}` })));
      const first = await r().get('/people');
      const listed = (first.body as { name: string }[])
        .map((p) => p.name)
        .filter((name) => name.startsWith('ord-'))
        .map((name) => name.slice(4));
      const folded = listed.map((name) => name.toLowerCase());
      expect(folded.indexOf('adam')).toBeLessThan(folded.indexOf('bea'));
      expect(folded.indexOf('bea')).toBeLessThan(folded.indexOf('zed'));
      expect(folded.indexOf('zed')).toBeLessThan(folded.indexOf('zoe'));
      expect(folded.indexOf('bea2')).toBeLessThan(folded.indexOf('zed'));
      expect(folded.slice(folded.indexOf('adam'), folded.indexOf('adam') + 3)).toEqual(['adam', 'adam', 'adam']);
      for (let run = 0; run < 3; run++) {
        expect((await r().get('/people')).body).toEqual(first.body);
      }
      await app.people.deleteMany({ name: /^ord-/ });
    });
  });

  describe('D3: only JSON bodies', () => {
    const body = () => JSON.stringify({ personId: mara, address: 'ctype.zz', via: 'typed' });
    const count = () => app.visits.countDocuments({ address: 'ctype.zz' });

    it.each([
      ['application/json'],
      ['application/json; charset=utf-8'],
      ['Application/JSON; Charset=UTF-8'],
      ['APPLICATION/JSON'],
      ['application/json;charset=utf-8;foo=bar'],
    ])('accepts Content-Type %s', async (type) => {
      const before = await count();
      const response = await r().post('/visits').set('Content-Type', type).send(body());
      expect(response.status).toBe(201);
      expect(await count()).toBe(before + 1);
    });

    it.each([
      ['text/plain'],
      ['text/plain; charset=utf-8'],
      ['TEXT/PLAIN'],
      ['application/x-www-form-urlencoded'],
      ['multipart/form-data; boundary=x'],
      ['application/vnd.api+json'],
      ['application/jsonx'],
      ['application/json-seq'],
      ['text/json'],
      ['application/*'],
      ['*/*'],
      ['json'],
      ['application/json, text/plain'],
      ['text/plain; application/json'],
      [''],
    ])('refuses a JSON looking body sent as %j with 400 bad_request and stores nothing', async (type) => {
      const before = await count();
      const response = await r().post('/visits').set('Content-Type', type).send(body());
      expect(response.status).toBe(400);
      expect(response.body).toEqual({ statusCode: 400, code: 'bad_request', message: expect.any(String) });
      expect(await count()).toBe(before);
    });

    it('refuses a form post to /sites and to /visits and stores nothing', async () => {
      const form = { address: 'form.zz', title: 'F', html: '<p>f</p>', authorId: mara, personId: mara, via: 'typed' };
      for (const path of ['/sites', '/visits']) {
        const response = await r().post(path).type('form').send(form);
        expect(response.status).toBe(400);
        expect(response.body.code).toBe('bad_request');
      }
      expect(await app.sites.countDocuments({ address: 'form.zz' })).toBe(0);
      expect(await app.visits.countDocuments({ address: 'form.zz' })).toBe(0);
    });

    it('answers an unknown charset or content encoding with 415 bad_request', async () => {
      for (const headers of [
        { 'Content-Type': 'application/json; charset=bogus' },
        { 'Content-Type': 'application/json', 'Content-Encoding': 'bogus' },
      ]) {
        const response = await r().post('/visits').set(headers).send('{}');
        expect(response.status).toBe(415);
        expect(response.body).toEqual({ statusCode: 415, code: 'bad_request', message: expect.any(String) });
      }
    });

    it('lets GET requests through with no body, with or without a content type header', async () => {
      expect((await r().get('/sites')).status).toBe(200);
      expect((await r().get('/people').set('Content-Type', 'text/plain')).status).toBe(200);
      expect((await r().get('/search?q=hi').set('Content-Type', 'application/x-www-form-urlencoded')).status).toBe(200);
      expect((await r().get(`/visits?personId=${mara}`).set('Content-Type', 'application/json')).status).toBe(200);
    });

    it('answers a POST with no body at all with validation_failed, not a 500', async () => {
      for (const path of ['/sites', '/visits']) {
        const response = await r().post(path);
        expect(response.status).toBe(400);
        expect(['validation_failed', 'bad_request']).toContain(response.body.code);
      }
    });

    it('still answers unknown routes with 404 not_found whatever the body type', async () => {
      const response = await r().post('/nothing').type('form').send({ a: 1 });
      expect(response.status).toBe(404);
      expect(response.body.code).toBe('not_found');
    });
  });

  describe('D1, D2, D4, D5: search', () => {
    beforeAll(async () => {
      const page = async (address: string, title: string, html: string) => {
        const response = await publish({ address, title, html });
        expect(response.status, address).toBe(201);
      };
      await page('blocks.zz', 'Blocks', '<h1>Heron</h1><p>egret</p><ul><li>plover</li><li>dunlin</li></ul><table><tr><td>curlew</td><td>godwit</td></tr></table>knot<br>sanderling<div>turnstone</div>');
      await page('inline.zz', 'Inline', '<p><span class="cap">W</span>himbrel and red<em>shank</em> and green<b><i>sha</i></b>nk.</p>');
      await page('media.zz', 'Media', '<p>avocet<img src="http://x.example/ocelot.png" alt="jaguarundi">stilt</p><video src="x">fallbackword</video><script>scriptword()</script><style>.styleword{}</style><details><summary>summaryword</summary>detailword</details>');
      await page('apostrophe.zz', 'Apostrophes', "<p>The ferry leaves at nine o'clock from the fisherman's hut near the dogs' bowls. 'Tis rock'n'roll at the ’quay’ and o’clock again.</p>");
      await page('plain.zz', 'Plain words', '<p>A fisherman fixed a clock while his dog watched the quay.</p>');
      await page('code.zz', 'Code', '<p>Rename snake_case_name and __dunder__ and _private before the merge.</p>');
      await page('stems.zz', 'Stems', `<p>${'Filler sentence about nothing in particular goes here. '.repeat(5)}She will run and swim now; we stopped planning the tides. The season at sea is caring for a car.</p>`);
      await page('stoponly.zz', 'The And Of', '<p>The and of it is that this was there.</p>');
    });

    it.each([
      ['heron'], ['egret'], ['plover'], ['dunlin'], ['curlew'], ['godwit'], ['knot'], ['sanderling'], ['turnstone'],
    ])('still finds the block separated word %s', async (word) => {
      expect((await search(word)).map((x) => x.address)).toEqual(['blocks.zz']);
    });

    it.each([['heronegret'], ['ploverdunlin'], ['curlewgodwit'], ['knotsanderling']])(
      'does not run block separated words together: %s finds nothing',
      async (word) => {
        expect(await search(word)).toEqual([]);
      },
    );

    it.each([['whimbrel'], ['redshank'], ['greenshank']])('finds %s across inline tags', async (word) => {
      expect((await search(word)).map((x) => x.address)).toEqual(['inline.zz']);
    });

    it.each([['shank'], ['himbrel'], ['sha']])('does not find the fragment %s any more', async (word) => {
      expect(await search(word)).toEqual([]);
    });

    it('searches the words around dropped tags and their fallback text, never alt text, file names, script or style', async () => {
      for (const word of ['fallbackword', 'summaryword', 'detailword']) {
        expect((await search(word)).map((x) => x.address), word).toEqual(['media.zz']);
      }
      for (const word of ['jaguarundi', 'ocelot', 'scriptword', 'styleword']) {
        expect(await search(word), word).toEqual([]);
      }
    });

    it('keeps the words on either side of a removed image apart: "avocet<img>stilt" read as two words before the image was dropped', async () => {
      const got = await r().get('/sites/media.zz');
      expect(got.body.html).not.toContain('avocetstilt');
      expect((await search('avocet')).map((x) => x.address)).toEqual(['media.zz']);
      expect((await search('stilt')).map((x) => x.address)).toEqual(['media.zz']);
    });

    it.each([
      ["o'clock", ["o'clock"]],
      ["O'CLOCK", ["o'clock"]],
      ["rock'n'roll", ["rock'n'roll"]],
      ["fisherman's", ["fisherman's"]],
    ])('finds %s as written and marks it', async (q, expected) => {
      const results = await search(q);
      const hit = results.find((x) => x.address === 'apostrophe.zz');
      expect(hit).toBeDefined();
      expect(marked(hit)).toEqual(expected);
    });

    it('treats leading and trailing apostrophes and curly quotes as punctuation', async () => {
      expect((await search("'tis")).map((x) => x.address)).toEqual(['apostrophe.zz']);
      expect((await search("dogs'")).map((x) => x.address)).toContain('apostrophe.zz');
      expect((await search("'quay'")).map((x) => x.address).sort()).toEqual(['apostrophe.zz', 'plain.zz']);
      expect((await search('’quay’')).map((x) => x.address).sort()).toEqual(['apostrophe.zz', 'plain.zz']);
      expect(await search("'")).toEqual([]);
      expect(await search("''' ' ’’")).toEqual([]);
      expect(await search("_ __ '_'")).toEqual([]);
    });

    it('a possessive still finds the plain word and the plain word finds the possessive', async () => {
      expect((await search('fisherman')).map((x) => x.address).sort()).toEqual(['apostrophe.zz', 'plain.zz']);
      expect((await search("fisherman's")).map((x) => x.address).sort()).toEqual(['apostrophe.zz', 'plain.zz']);
      expect((await search('clock')).map((x) => x.address)).toContain('plain.zz');
    });

    it('an apostrophe cannot smuggle a quote or a hyphen operator into the index query', async () => {
      for (const q of [`o'clock" -fisherman "`, `'-fisherman`, `x' OR '1'='1`, `"'"`, `-'clock`]) {
        const response = await r().get('/search').query({ q });
        expect(response.status, q).toBe(200);
      }
      expect((await search(`o'clock -fisherman`)).map((x) => x.address).sort()).toEqual(['apostrophe.zz', 'plain.zz']);
    });

    it('finds snake_case_name as written and marks it', async () => {
      const results = await search('snake_case_name');
      expect(results.map((x) => x.address)).toEqual(['code.zz']);
      expect(marked(results[0])).toEqual(['snake_case_name']);
    });

    it('finds a word that starts or ends with underscores when it is typed as written (_private, __dunder__)', async () => {
      expect((await search('_private')).map((x) => x.address)).toEqual(['code.zz']);
      expect((await search('__dunder__')).map((x) => x.address)).toEqual(['code.zz']);
    });

    it.each([
      ['running', 'run'],
      ['swimming', 'swim'],
      ['runs', 'run'],
      ['stop', 'stopped'],
      ['plan', 'planning'],
      ['tide', 'tides'],
    ])('the query %s marks %s', async (q, word) => {
      const hit = (await search(q)).find((x) => x.address === 'stems.zz');
      expect(hit).toBeDefined();
      expect(marked(hit)).toContain(word);
    });

    it('does not mark words that merely share letters with the query', async () => {
      const hit = (await search('run')).find((x) => x.address === 'stems.zz');
      expect(marked(hit)).toEqual(['run']);
      const tides = (await search('tides')).find((x) => x.address === 'stems.zz');
      expect(marked(tides)).toEqual(['tides']);
      const planning = (await search('planning')).find((x) => x.address === 'stems.zz');
      expect(marked(planning)).toEqual(['planning']);
    });

    it('never marks a stop word, and shows the real match for a mixed query', async () => {
      for (const q of ['the tides', 'and the of tides', 'tides the', 'THE Tides']) {
        const hit = (await search(q)).find((x) => x.address === 'stems.zz');
        expect(hit, q).toBeDefined();
        expect(marked(hit), q).toEqual(['tides']);
      }
    });

    it.each([['the'], ['the and of'], ['this was there'], ['is it that']])(
      'a query of stop words only (%s) gives no results, even for a page titled with them',
      async (q) => {
        expect(await search(q)).toEqual([]);
      },
    );

    it.each([['will'], ['now'], ['can'], ['just']])(
      'marks "%s" when it is the only reason the page matched: the index does not ignore it, so the snippet must not either',
      async (q) => {
        await publish({ address: 'modal.zz', title: 'Modal', html: `<p>${'Filler sentence about nothing in particular goes here. '.repeat(5)}Yes we can, and we just will, right now.</p>` });
        const hit = (await search(q)).find((x) => x.address === 'modal.zz');
        expect(hit).toBeDefined();
        expect(marked(hit)).toEqual([q]);
      },
    );

    it('ordinary searches did not regress: title beats body, results are capped and ordered', async () => {
      await publish({ address: 'godwit-title.zz', title: 'Godwit', html: '<p>Nothing else.</p>' });
      expect((await search('godwit')).map((x) => x.address)).toEqual(['godwit-title.zz', 'blocks.zz']);
      const first = await search('fisherman clock dog quay');
      expect(first[0].address).toBe('plain.zz');
      expect(await search('fisherman clock dog quay')).toEqual(first);
    });
  });

  describe('no 500 anywhere', () => {
    it('answers a sweep of hostile requests without a single 5xx', async () => {
      const big = 'A'.repeat(4000);
      const requests = [
        r().get(`/sites/${big}`),
        r().get('/sites/%00%00'),
        r().get(`/search?q=${"'".repeat(200)}`),
        r().get(`/search?q=${'_'.repeat(200)}`),
        r().get(`/search?q=${encodeURIComponent("a'".repeat(100))}`),
        r().get(`/search?q=${encodeURIComponent("'a_'b_".repeat(30))}`),
        r().get(`/visits?personId=${mara}&cursor=${big.slice(0, 200)}`),
        r().get(`/visits?personId=${mara}&cursor=%00`),
        r().get(`/visits?personId=${mara}&limit=${'9'.repeat(3000)}`),
        publish({ title: '\u0000'.repeat(1000) }),
        publish({ title: '\ud800\udc00'.repeat(150) }),
        publish({ title: 'a'.repeat(100) + '\u0000'.repeat(100_000) }),
        publish({ address: '\u0000' }),
        publish({ address: 'http://'.repeat(2000) }),
        publish({ html: '<td colspan="'.repeat(5000) }),
        publish({ html: '<details>'.repeat(20_000) }),
        publish({ html: '<span>'.repeat(20_000) + 'x' }),
        r().post('/visits').send({ personId: mara, address: 'http://'.repeat(30), via: 'typed' }),
        r().post('/visits').send({ personId: mara, address: '\u0000'.repeat(253), via: 'typed' }),
        r().post('/visits').set('Content-Type', 'application/json').send('{"personId":'),
        r().post('/sites').set('Content-Type', 'application/json; charset=utf-16').send('{}'),
      ];
      for (const pending of requests) {
        const response = await pending;
        expect(response.status).toBeLessThan(500);
        if (response.status >= 400) {
          expect(response.body.statusCode).toBe(response.status);
          expect(typeof response.body.code).toBe('string');
          expect(response.body.code).not.toBe('error');
        }
      }
    });
  });
});
