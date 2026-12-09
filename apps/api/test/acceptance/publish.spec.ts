import request from 'supertest';
import { normalizeAddress } from '../../src/common/address.js';
import { createTestApp, TestApp } from '../../src/common/test-app.js';

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const KB200 = 200 * 1024;
const MIB = 1024 * 1024;

describe('publish and browse', () => {
  let app: TestApp;
  let maraId: string;

  const publish = (body: Record<string, unknown>) =>
    request(app.server).post('/sites').send(body);
  const page = (overrides: Record<string, unknown> = {}) => ({
    address: 'tidepool.zz',
    title: 'Tidepool Notes',
    html: '<h1>Tidepool</h1><p>Limpets and anemones.</p>',
    authorId: maraId,
    ...overrides,
  });
  const label = (n: number) => 'a'.repeat(n);

  beforeAll(async () => {
    app = await createTestApp('acceptancepublish');
    maraId = String((await app.people.create({ name: 'mara' }))._id);
  });
  afterAll(() => app?.close());
  beforeEach(() => app.sites.deleteMany({}));

  describe('address boundaries', () => {
    it('accepts an address of exactly 253 characters and serves it back', async () => {
      const address = [label(63), label(63), label(63), label(61)].join('.');
      expect(address).toHaveLength(253);
      await publish(page({ address })).expect(201);
      const got = await request(app.server).get(`/sites/${address}`);
      expect(got.status).toBe(200);
      expect(got.body.address).toBe(address);
    });

    it('refuses an address of 254 characters with invalid_address', async () => {
      const address = [label(63), label(63), label(63), label(62)].join('.');
      expect(address).toHaveLength(254);
      const response = await publish(page({ address }));
      expect(response.status).toBe(400);
      expect(response.body.code).toBe('invalid_address');
    });

    it('accepts a 63 character label and refuses a 64 character one', async () => {
      await publish(page({ address: `${label(63)}.zz` })).expect(201);
      const response = await publish(page({ address: `${label(64)}.zz` }));
      expect(response.status).toBe(400);
      expect(response.body.code).toBe('invalid_address');
    });

    it.each([
      ['a single label', 'tidepool'],
      ['a leading dot', '.tidepool.zz'],
      ['a trailing dot', 'tidepool.zz.'],
      ['a doubled dot', 'tide..pool.zz'],
      ['a label starting with a hyphen', '-tide.zz'],
      ['a label ending with a hyphen', 'tide-.zz'],
      ['a last label starting with a hyphen', 'tide.-zz'],
      ['a non ASCII letter', 'café.zz'],
      ['an emoji', 'tide🌊.zz'],
      ['an underscore', 'tide_pool.zz'],
      ['a port', 'tidepool.zz:8080'],
      ['a path', 'tidepool.zz/shells'],
      ['a query', 'tidepool.zz?x=1'],
      ['a fragment', 'tidepool.zz#top'],
      ['a user part', 'user@tidepool.zz'],
      ['an inner space', 'tide pool.zz'],
      ['an inner tab', 'tide\tpool.zz'],
      ['a null byte', 'tidepool.zz\u0000'],
      ['a protocol relative prefix', '//tidepool.zz'],
      ['a scheme without slashes', 'http:tidepool.zz'],
      ['two schemes', 'http://http://tidepool.zz'],
      ['percent encoding', 'tidepool%2Ezz'],
      ['only dots', '...'],
      ['only a scheme', 'http://'],
    ])('refuses an address with %s', async (_name, address) => {
      const response = await publish(page({ address }));
      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({
        statusCode: 400,
        code: 'invalid_address',
        message: expect.any(String),
      });
      expect(await app.sites.countDocuments()).toBe(0);
    });

    it.each([
      ['punycode', 'xn--caf-dma.zz', 'xn--caf-dma.zz'],
      ['one character labels', 'a.b', 'a.b'],
      ['digits only', '1.2.3.4', '1.2.3.4'],
      ['uppercase with a hyphen', 'TIDE-POOL.ZZ', 'tide-pool.zz'],
      ['surrounding tabs and newlines', '\t tidepool.zz \r\n', 'tidepool.zz'],
      ['many trailing slashes', 'tidepool.zz///', 'tidepool.zz'],
      ['an https scheme in capitals', 'HTTPS://tidepool.zz', 'tidepool.zz'],
    ])('accepts %s and stores it normalised', async (_n, address, stored) => {
      const response = await publish(page({ address }));
      expect(response.status).toBe(201);
      expect(response.body.address).toBe(stored);
      const documents = await app.sites.find().lean();
      expect(documents.map((site) => site.address)).toEqual([stored]);
      expect(normalizeAddress(stored)).toBe(stored);
    });

    it('answers invalid_address, not validation_failed, for an address that is far too long (docs: wrong shape is invalid_address)', async () => {
      const response = await publish(page({ address: `${label(298)}.zz` }));
      expect(response.status).toBe(400);
      expect(response.body.code).toBe('invalid_address');
    });
  });

  describe('title boundaries', () => {
    it('accepts a one character title', async () => {
      const response = await publish(page({ title: 'x' }));
      expect(response.status).toBe(201);
      expect(response.body.title).toBe('x');
    });

    it('accepts 200 characters that only pass 200 because of surrounding whitespace', async () => {
      const response = await publish(
        page({ title: `   ${'x'.repeat(200)}   ` }),
      );
      expect(response.status).toBe(201);
      expect(response.body.title).toBe('x'.repeat(200));
    });

    it.each([
      ['empty', ''],
      ['tabs and newlines only', '\t\n\r '],
      ['non breaking spaces only', '  '],
      ['201 characters', 'x'.repeat(201)],
    ])('refuses a title that is %s', async (_name, title) => {
      const response = await publish(page({ title }));
      expect(response.status).toBe(400);
      expect(response.body.code).toBe('validation_failed');
      expect(response.body.details).toEqual([
        expect.stringMatching(/^title: /),
      ]);
    });

    it('keeps markup in a title as plain data', async () => {
      const title = '<script>alert(1)</script> & "quotes" <b>';
      const response = await publish(page({ title }));
      expect(response.status).toBe(201);
      const got = await request(app.server).get('/sites/tidepool.zz');
      expect(got.body.title).toBe(title);
    });

    it('never lets control characters or null bytes reach storage: they are stripped, tabs and line breaks become spaces', async () => {
      const response = await publish(
        page({ title: '\u0000Tide\u0000pool\u0007\u001b[31m\tNotes\r\nTwo\u007f\u0085\u009f\u0000' }),
      );
      expect(response.status).toBe(201);
      expect(response.body.title).toBe('Tidepool[31m Notes Two');
      const stored = await app.sites.findOne({ address: 'tidepool.zz' }).lean();
      expect(stored?.title).toBe('Tidepool[31m Notes Two');
      // eslint-disable-next-line no-control-regex
      expect(stored?.title).not.toMatch(/[\u0000-\u001f\u007f-\u009f]/);
      const got = await request(app.server).get('/sites/tidepool.zz');
      expect(got.body.title).toBe('Tidepool[31m Notes Two');
      const list = await request(app.server).get('/sites');
      expect(list.body[0].title).toBe('Tidepool[31m Notes Two');
      const search = await request(app.server).get('/search?q=tidepool');
      expect(search.body.results[0].title).toBe('Tidepool[31m Notes Two');
    });

    it.each([
      ['only null bytes', '\u0000\u0000'],
      ['only control characters', '\u0001\u0007\u001b\u007f\u009f'],
      ['control characters and spaces', ' \u0000 \t \u0007 \n '],
      ['a zero width space', '\u200b'],
      ['zero width joiners and a byte order mark', '\u200d\u200c\ufeff\u2060'],
      ['bidi controls only', '\u202e\u202d\u2066\u2069'],
      ['a soft hyphen', '\u00ad'],
      ['exotic spaces', '\u2003\u3000\u2028\u2029\u00a0'],
      ['a lone surrogate', '\ud800'],
    ])('refuses a title that is %s: nothing visible is left', async (_name, title) => {
      const response = await publish(page({ title }));
      expect(response.status).toBe(400);
      expect(response.body.code).toBe('validation_failed');
      expect(response.body.details).toEqual([expect.stringMatching(/^title: /)]);
      expect(await app.sites.countDocuments()).toBe(0);
    });

    it('refuses a title made only of characters that render as nothing, such as the Hangul filler or the blank Braille pattern (decision: at least one visible character)', async () => {
      for (const title of ['\u3164', '\u2800', '\uffa0\u3164']) {
        const response = await publish(page({ title }));
        expect(response.status, JSON.stringify(title)).toBe(400);
      }
    });

    it('keeps zero width joiners inside real text, so emoji families and joined scripts survive', async () => {
      const title = 'Family 👨‍👩‍👧 and क्‍ष';
      const response = await publish(page({ title }));
      expect(response.status).toBe(201);
      expect(response.body.title).toBe(title);
    });

    it('measures the 200 characters after stripping, and refuses 201 visible ones', async () => {
      const ok = await publish(
        page({ title: `\u0000\t${'x'.repeat(200)}\u0000\n\u0007` }),
      );
      expect(ok.status).toBe(201);
      expect(ok.body.title).toBe('x'.repeat(200));
      await app.sites.deleteMany({});
      const over = await publish(page({ title: `${'x'.repeat(201)}\u0000` }));
      expect(over.status).toBe(400);
    });

    it('does not let a control character hide a join: a title of visible text plus controls keeps only the text', async () => {
      const response = await publish(page({ title: 'a\u0000b\u0008c' }));
      expect(response.status).toBe(201);
      expect(response.body.title).toBe('abc');
    });
  });

  describe('html boundaries', () => {
    it('accepts exactly 200 KB of multi byte characters', async () => {
      // 3 bytes each, plus ASCII to land exactly on the limit.
      const html = '海'.repeat(Math.floor(KB200 / 3)) + 'ab'.slice(0, KB200 % 3);
      expect(Buffer.byteLength(html, 'utf8')).toBe(KB200);
      const response = await publish(page({ html }));
      expect(response.status).toBe(201);
      expect(response.body.html).toBe(html);
    });

    it('refuses 200 KB plus one byte of multi byte characters with 400, not 413', async () => {
      const html =
        '海'.repeat(Math.floor(KB200 / 3)) + 'abc'.slice(0, (KB200 % 3) + 1);
      expect(Buffer.byteLength(html, 'utf8')).toBe(KB200 + 1);
      const response = await publish(page({ html }));
      expect(response.status).toBe(400);
      expect(response.body.details).toEqual(['html: must be at most 200 KB']);
    });

    it.each([
      ['empty', ''],
      ['spaces', '    '],
      ['tabs and newlines', '\n\t\r\n'],
    ])('refuses html that is %s with validation_failed', async (_n, html) => {
      const response = await publish(page({ html }));
      expect(response.status).toBe(400);
      expect(response.body.code).toBe('validation_failed');
    });

    it.each([
      ['only a comment', '<!-- nothing to see -->'],
      ['only a script and whitespace', ' <script>alert(1)</script>\n '],
      ['only forbidden empty tags', '<iframe src="http://x"></iframe><base href="http://x">'],
    ])('refuses html that is %s with empty_page', async (_n, html) => {
      const response = await publish(page({ html }));
      expect(response.status).toBe(400);
      expect(response.body.code).toBe('empty_page');
      expect(await app.sites.countDocuments()).toBe(0);
    });

    const bodyOfSize = (bytes: number) => {
      const base = JSON.stringify({ ...page(), pad: '' });
      return base.replace(
        '"pad":""',
        `"pad":"${'x'.repeat(bytes - Buffer.byteLength(base))}"`,
      );
    };

    it('accepts a JSON body of exactly 1 MiB', async () => {
      const body = bodyOfSize(MIB);
      expect(Buffer.byteLength(body)).toBe(MIB);
      const response = await request(app.server)
        .post('/sites')
        .set('Content-Type', 'application/json')
        .send(body);
      expect(response.status).toBe(201);
    });

    it('answers 413 payload_too_large for a JSON body of 1 MiB plus one byte', async () => {
      const response = await request(app.server)
        .post('/sites')
        .set('Content-Type', 'application/json')
        .send(bodyOfSize(MIB + 1));
      expect(response.status).toBe(413);
      expect(response.body).toEqual({
        statusCode: 413,
        code: 'payload_too_large',
        message: expect.any(String),
      });
      expect(await app.sites.countDocuments()).toBe(0);
    });
  });

  describe('wrong types and injection shaped input', () => {
    const wrong: [string, unknown][] = [
      ['a number', 42],
      ['a boolean', true],
      ['null', null],
      ['an array', ['tidepool.zz']],
      ['an object', { $ne: null }],
      ['an operator object', { $gt: '' }],
    ];
    const cases = ['address', 'title', 'html', 'authorId'].flatMap((field) =>
      wrong.map(([name, value]) => [field, name, value] as const),
    );

    it.each(cases)('refuses %s that is %s', async (field, _name, value) => {
      const response = await publish(page({ [field]: value }));
      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({
        statusCode: 400,
        code: 'validation_failed',
        message: expect.any(String),
      });
      expect(response.body.details).toEqual([
        expect.stringMatching(new RegExp(`^${field}: `)),
      ]);
      expect(await app.sites.countDocuments()).toBe(0);
    });

    it('reports every bad field at once', async () => {
      const response = await publish({});
      expect(response.status).toBe(400);
      expect(response.body.details).toHaveLength(4);
    });

    it('ignores _id, id, text, authorId aliases and other unknown fields a client sends', async () => {
      const response = await publish(
        page({
          _id: '5eed00020000000000000001',
          id: '5eed00020000000000000001',
          text: 'injected search text zanzibar',
          __v: 7,
          author: { id: 'x', name: 'root' },
          publishedAt: '1999-01-01T00:00:00.000Z',
        }),
      );
      expect(response.status).toBe(201);
      expect(Object.keys(response.body).sort()).toEqual([
        'address',
        'author',
        'html',
        'publishedAt',
        'title',
        'updatedAt',
      ]);
      expect(response.body.author).toEqual({ id: maraId, name: 'mara' });
      const stored = await app.sites.findOne({ address: 'tidepool.zz' }).lean();
      expect(String(stored?._id)).not.toBe('5eed00020000000000000001');
      expect(stored?.text).toBe('Tidepool Limpets and anemones.');
      expect(stored).not.toHaveProperty('__v');
    });

    it('accepts an authorId in capitals and answers with the canonical id', async () => {
      const response = await publish(page({ authorId: maraId.toUpperCase() }));
      expect(response.status).toBe(201);
      expect(response.body.author.id).toBe(maraId);
    });

    it('survives prototype shaped keys and duplicate keys without a 500', async () => {
      const response = await request(app.server)
        .post('/sites')
        .set('Content-Type', 'application/json')
        .send(
          `{"address":"tidepool.zz","title":"one","title":"two","html":"<p>x</p>","authorId":"${maraId}","__proto__":{"polluted":1},"constructor":{"prototype":{"polluted":1}}}`,
        );
      expect(response.status).toBe(201);
      expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    });
  });

  describe('duplicates', () => {
    it.each([
      ['capitals', 'TIDEPOOL.ZZ'],
      ['an http scheme', 'http://tidepool.zz'],
      ['a trailing slash', 'tidepool.zz/'],
      ['surrounding spaces', '  tidepool.zz  '],
      ['all of them', ' HTTPS://TidePool.zz/// '],
    ])('answers 409 when the address is taken, written with %s', async (_n, address) => {
      await publish(page()).expect(201);
      const response = await publish(page({ address, title: 'Second' }));
      expect(response.status).toBe(409);
      expect(response.body).toEqual({
        statusCode: 409,
        code: 'address_taken',
        message: expect.any(String),
      });
      expect(await app.sites.countDocuments()).toBe(1);
    });

    it('lets exactly one of 30 simultaneous publishes win, however each writes the address', async () => {
      const forms = [
        'race.zz',
        'RACE.ZZ',
        'http://race.zz',
        'https://Race.zz/',
        ' race.zz ',
        'race.zz//',
      ];
      const responses = await Promise.all(
        Array.from({ length: 30 }, (_, index) =>
          publish(
            page({ address: forms[index % forms.length], title: `T${index}` }),
          ),
        ),
      );
      const statuses = responses.map((response) => response.status);
      expect(statuses.filter((status) => status === 201)).toHaveLength(1);
      expect(statuses.filter((status) => status === 409)).toHaveLength(29);
      const stored = await app.sites.find().lean();
      expect(stored).toHaveLength(1);
      const winner = responses.find((response) => response.status === 201);
      expect(stored[0].title).toBe(winner?.body.title);
      expect(stored[0].address).toBe('race.zz');
    });
  });

  describe('publish, then use it at once', () => {
    it('is fetchable, listed, counted for its author and searchable by a body word straight away', async () => {
      const published = await publish(
        page({
          address: 'Fresh.zz',
          title: 'Fresh Page',
          html: '<p>A paragraph about <em>bladderwrack</em>.</p>',
        }),
      );
      expect(published.status).toBe(201);
      expect(published.body.publishedAt).toMatch(ISO);

      const got = await request(app.server).get('/sites/fresh.zz');
      expect(got.status).toBe(200);
      expect(got.body).toEqual(published.body);

      const list = await request(app.server).get('/sites');
      expect(list.body).toEqual([
        {
          address: 'fresh.zz',
          title: 'Fresh Page',
          author: { id: maraId, name: 'mara' },
          publishedAt: published.body.publishedAt,
        },
      ]);

      const people = await request(app.server).get('/people');
      expect(people.body).toEqual([{ id: maraId, name: 'mara', siteCount: 1 }]);

      const search = await request(app.server).get('/search?q=bladderwrack');
      expect(search.status).toBe(200);
      expect(
        search.body.results.map((r: { address: string }) => r.address),
      ).toEqual(['fresh.zz']);
    });

    it('stores text without any markup and never leaks it, _id or authorId over HTTP', async () => {
      await publish(
        page({
          html: '<style>p{color:red}</style><div class="k"><p>One<br>two &amp; three</p><ul><li>four</li></ul></div>',
        }),
      ).expect(201);
      const stored = await app.sites.findOne({ address: 'tidepool.zz' }).lean();
      expect(stored?.text).toBe('One two & three four');
      const got = await request(app.server).get('/sites/tidepool.zz');
      const list = await request(app.server).get('/sites');
      for (const body of [got.body, list.body[0]]) {
        expect(body).not.toHaveProperty('_id');
        expect(body).not.toHaveProperty('__v');
        expect(body).not.toHaveProperty('text');
        expect(body).not.toHaveProperty('authorId');
      }
    });

    it('lists sites published in the same instant in address order', async () => {
      const at = new Date('2026-01-01T00:00:00.000Z');
      await app.sites.create(
        ['c.zz', 'a.zz', 'b.zz'].map((address) => ({
          address,
          title: address,
          html: '<p>x</p>',
          text: 'x',
          authorId: maraId,
          publishedAt: at,
        })),
      );
      const list = await request(app.server).get('/sites');
      expect(list.body.map((s: { address: string }) => s.address)).toEqual([
        'a.zz',
        'b.zz',
        'c.zz',
      ]);
    });
  });

  describe('GET /sites/:address with odd addresses', () => {
    it.each([
      ['a null byte', '%00'],
      ['a blank', '%20'],
      ['a trailing dot', 'tidepool.zz.'],
      ['a query inside the address', 'tidepool.zz%3Fa%3D1'],
      ['a fragment inside the address', 'tidepool.zz%23a'],
      ['a port', 'tidepool.zz%3A80'],
      ['an operator object', encodeURIComponent('{"$gt":""}')],
      ['a regex', encodeURIComponent('.*')],
      ['a very long address', 'a.'.repeat(2000) + 'zz'],
      ['an IDN', encodeURIComponent('café.zz')],
      ['a path traversal', '..%2F..%2Fetc%2Fpasswd'],
    ])('answers 404 no_such_address for %s, never the published page and never 500', async (_n, path) => {
      await publish(page()).expect(201);
      const response = await request(app.server).get(`/sites/${path}`);
      expect(response.status).toBe(404);
      expect(response.body).toEqual({
        statusCode: 404,
        code: 'no_such_address',
        message: expect.any(String),
        address: expect.any(String),
      });
    });

    it('finds the page whatever the case, scheme, slashes or padding in the URL', async () => {
      await publish(page()).expect(201);
      for (const path of [
        'TIDEPOOL.ZZ',
        'http%3A%2F%2Ftidepool.zz',
        'tidepool.zz%2F%2F',
        '%20%09tidepool.zz%0A',
      ]) {
        const response = await request(app.server).get(`/sites/${path}`);
        expect(response.status, path).toBe(200);
        expect(response.body.address).toBe('tidepool.zz');
      }
    });
  });
});
