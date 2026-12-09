import request from 'supertest';
import { createTestApp, TestApp } from '../common/test-app.js';
import { MAX_HTML_BYTES } from './sites.service.js';

describe('sites', () => {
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

  beforeAll(async () => {
    app = await createTestApp('sites');
    const mara = await app.people.create({ name: 'mara' });
    maraId = String(mara._id);
  });
  afterAll(() => app?.close());
  beforeEach(() => app.sites.deleteMany({}));

  describe('POST /sites', () => {
    it('publishes a page and returns it', async () => {
      const before = Date.now();
      const response = await publish(page()).expect(201);

      expect(response.body).toEqual({
        address: 'tidepool.zz',
        title: 'Tidepool Notes',
        html: '<h1>Tidepool</h1><p>Limpets and anemones.</p>',
        author: { id: maraId, name: 'mara' },
        publishedAt: expect.any(String),
        updatedAt: null,
      });
      const publishedAt = Date.parse(response.body.publishedAt);
      expect(publishedAt).toBeGreaterThanOrEqual(before);
      expect(publishedAt).toBeLessThanOrEqual(Date.now());
    });

    it('normalises the address, trims the title, sanitises the html and stores search text', async () => {
      const response = await publish(
        page({
          address: '  HTTP://Tidepool.ZZ/ ',
          title: '  Tidepool Notes  ',
          html: '<p onclick="steal()">Hello <b>crab</b></p><script>steal()</script>',
        }),
      ).expect(201);

      expect(response.body.address).toBe('tidepool.zz');
      expect(response.body.title).toBe('Tidepool Notes');
      expect(response.body.html).toBe('<p>Hello <b>crab</b></p>');
      const stored = await app.sites.findOne({ address: 'tidepool.zz' }).lean();
      expect(stored?.text).toBe('Hello crab');
    });

    it('ignores a publishedAt sent by the client', async () => {
      const response = await publish(
        page({ publishedAt: '2001-01-01T00:00:00.000Z' }),
      ).expect(201);
      expect(response.body.publishedAt).not.toBe('2001-01-01T00:00:00.000Z');
    });

    it.each([
      ['one label', 'tidepool'],
      ['a path', 'tidepool.zz/shells'],
      ['a space', 'tide pool.zz'],
      ['empty', ''],
    ])('refuses an address with %s', async (_name, address) => {
      const response = await publish(page({ address })).expect(400);
      expect(response.body).toMatchObject({
        statusCode: 400,
        code: 'invalid_address',
        message: expect.any(String),
      });
    });

    it.each([
      ['a missing title', { title: undefined }, 'title'],
      ['a blank title', { title: '   ' }, 'title'],
      ['a title over 200 characters', { title: 'x'.repeat(201) }, 'title'],
      ['missing html', { html: undefined }, 'html'],
      ['blank html', { html: ' \n ' }, 'html'],
      ['html that is not a string', { html: 42 }, 'html'],
      ['a malformed authorId', { authorId: 'nope' }, 'authorId'],
      ['a missing address', { address: undefined }, 'address'],
    ])('refuses %s', async (_name, overrides, field) => {
      const response = await publish(page(overrides)).expect(400);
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

    it.each([
      ['zero width characters only', '\u200b\u200d\ufeff'],
      ['control characters only', '\u0000\u0007\u001b'],
      ['non breaking and other spaces only', '\u00a0\u2003 \u3000'],
    ])('refuses a title of %s', async (_name, title) => {
      const response = await publish(page({ title })).expect(400);
      expect(response.body).toMatchObject({ code: 'validation_failed' });
      expect(response.body.details).toEqual([
        'title: must have at least one visible character',
      ]);
    });

    it.each([
      ['a Hangul filler', '\u3164'],
      ['blank Braille', '\u2800'],
      ['half width and choseong fillers', '\uffa0\u115f\u1160'],
      ['a combining mark alone', '\u0301'],
    ])('refuses a title that renders as nothing: %s', async (_name, title) => {
      const response = await publish(page({ title })).expect(400);
      expect(response.body.details).toEqual([
        'title: must have at least one visible character',
      ]);
    });

    it('keeps bidi override characters in a title as they are', async () => {
      const title = 'abc\u202edef';
      const response = await publish(page({ title })).expect(201);
      expect(response.body.title).toBe(title);
    });

    it('answers invalid_address for a huge address without normalising it', async () => {
      const started = performance.now();
      const response = await publish(
        page({ address: `${'/ '.repeat(200_000)}x` }),
      ).expect(400);
      expect(response.body).toMatchObject({ code: 'invalid_address' });
      expect(performance.now() - started).toBeLessThan(1000);
    });

    it('keeps the words around a dropped image apart, in the page and in search text', async () => {
      const response = await publish(
        page({ html: '<p>avocet<img src="https://a.zz/x.png">stilt</p>' }),
      ).expect(201);
      expect(response.body.html).toBe('<p>avocet stilt</p>');
      const stored = await app.sites.findOne({ address: 'tidepool.zz' }).lean();
      expect(stored?.text).toBe('avocet stilt');
    });

    it('strips control characters and null bytes from a title', async () => {
      const response = await publish(
        page({ title: '\u0000Tide\u0007pool\tNotes\r\n<b> & "x"\u001b' }),
      ).expect(201);
      expect(response.body.title).toBe('Tidepool Notes <b> & "x"');
    });

    it('measures the title after cleaning it', async () => {
      await publish(page({ title: `\u0000${'x'.repeat(200)}\u0000` })).expect(
        201,
      );
    });

    it('answers invalid_address for an address of any length', async () => {
      const response = await publish(
        page({ address: `${'a'.repeat(5000)}.zz` }),
      ).expect(400);
      expect(response.body).toMatchObject({ code: 'invalid_address' });
      expect(response.body.message.length).toBeLessThan(100);
    });

    it('accepts a page with no visible text', async () => {
      const response = await publish(
        page({ html: '<style>p { color: red }</style><p></p>' }),
      ).expect(201);
      expect(response.body.html).toBe('<style>p { color: red }</style><p></p>');
    });

    it('drops images from a published page', async () => {
      const response = await publish(
        page({ html: '<p>Shell <img src="https://a.zz/pixel.gif"></p>' }),
      ).expect(201);
      expect(response.body.html).toBe('<p>Shell </p>');
    });

    it.each([
      ['a form', 'application/x-www-form-urlencoded'],
      ['plain text', 'text/plain'],
    ])('refuses a body sent as %s and stores nothing', async (_name, type) => {
      const response = await request(app.server)
        .post('/sites')
        .set('Content-Type', type)
        .send(`address=form.zz&title=T&html=x&authorId=${maraId}`)
        .expect(400);
      expect(response.body).toEqual({
        statusCode: 400,
        code: 'bad_request',
        message: expect.any(String),
      });
      expect(await app.sites.countDocuments()).toBe(0);
    });

    it.each([
      ['charset', { 'Content-Type': 'application/json; charset=bogus' }],
      [
        'content encoding',
        { 'Content-Type': 'application/json', 'Content-Encoding': 'bogus' },
      ],
    ])('answers an unknown %s with 415 bad_request', async (_name, headers) => {
      const response = await request(app.server)
        .post('/sites')
        .set(headers)
        .send('{}')
        .expect(415);
      expect(response.body).toEqual({
        statusCode: 415,
        code: 'bad_request',
        message: expect.any(String),
      });
    });

    it('accepts a title of exactly 200 characters', async () => {
      await publish(page({ title: 'x'.repeat(200) })).expect(201);
    });

    it('refuses an author who does not exist', async () => {
      const response = await publish(
        page({ authorId: '0123456789abcdef01234567' }),
      ).expect(400);
      expect(response.body).toMatchObject({ code: 'no_such_person' });
    });

    it('refuses html with nothing left after sanitising', async () => {
      const response = await publish(
        page({ html: '<script>alert(1)</script>' }),
      ).expect(400);
      expect(response.body).toMatchObject({ code: 'empty_page' });
    });

    it('accepts a page of exactly 200 KB, even one that grows when JSON escapes it', async () => {
      // Each newline is two bytes in JSON, so the body is about 300 KB.
      const html = 'a\n'.repeat(MAX_HTML_BYTES / 2);
      const response = await publish(page({ html })).expect(201);
      expect(response.body.html).toBe(html);
    });

    it('refuses a page one byte over 200 KB', async () => {
      const response = await publish(
        page({ html: 'x'.repeat(MAX_HTML_BYTES + 1) }),
      ).expect(400);
      expect(response.body).toMatchObject({ code: 'validation_failed' });
      expect(response.body.details).toEqual(['html: must be at most 200 KB']);
    });

    it('counts the 200 KB in bytes, not characters', async () => {
      // Two bytes each in UTF-8.
      await publish(page({ html: 'é'.repeat(MAX_HTML_BYTES / 2 + 1) })).expect(
        400,
      );
    });

    it('answers a body far over the limit with 413 in the usual shape', async () => {
      const response = await publish(
        page({ html: 'x'.repeat(2 * 1024 * 1024) }),
      ).expect(413);
      expect(response.body).toEqual({
        statusCode: 413,
        code: 'payload_too_large',
        message: expect.any(String),
      });
    });

    it('answers unreadable JSON with 400 in the usual shape', async () => {
      const response = await request(app.server)
        .post('/sites')
        .set('Content-Type', 'application/json')
        .send('{"address": ')
        .expect(400);
      expect(response.body).toEqual({
        statusCode: 400,
        code: 'bad_request',
        message: expect.any(String),
      });
    });

    it('refuses an address that is taken, however it is written', async () => {
      await publish(page()).expect(201);
      const response = await publish(
        page({ address: 'https://TIDEPOOL.zz/', title: 'Second' }),
      ).expect(409);

      expect(response.body).toEqual({
        statusCode: 409,
        code: 'address_taken',
        message: expect.any(String),
      });
      const stored = await app.sites.find().lean();
      expect(stored.map((site) => site.title)).toEqual(['Tidepool Notes']);
    });

    it('lets exactly one of several simultaneous publishes win', async () => {
      const responses = await Promise.all(
        ['A', 'B', 'C', 'D', 'E', 'F'].map((title) => publish(page({ title }))),
      );

      const statuses = responses
        .map((response) => response.status)
        .sort((a, b) => a - b);
      expect(statuses).toEqual([201, 409, 409, 409, 409, 409]);
      const winner = responses.find((response) => response.status === 201);
      const stored = await app.sites.find().lean();
      expect(stored.map((site) => site.title)).toEqual([winner?.body.title]);
    });
  });

  describe('GET /sites/:address', () => {
    it('returns the page', async () => {
      const published = await publish(page()).expect(201);
      const response = await request(app.server)
        .get('/sites/tidepool.zz')
        .expect(200);
      expect(response.body).toEqual(published.body);
      expect(Object.keys(response.body).sort()).toEqual([
        'address',
        'author',
        'html',
        'publishedAt',
        'title',
        'updatedAt',
      ]);
    });

    it('normalises the address in the URL', async () => {
      await publish(page()).expect(201);
      const response = await request(app.server)
        .get(`/sites/${encodeURIComponent(' HTTPS://TidePool.zz/ ')}`)
        .expect(200);
      expect(response.body.address).toBe('tidepool.zz');
    });

    it('answers 404 with the normalised address when nothing is there', async () => {
      const response = await request(app.server)
        .get('/sites/Nowhere.ZZ')
        .expect(404);
      expect(response.body).toEqual({
        statusCode: 404,
        code: 'no_such_address',
        message: expect.any(String),
        address: 'nowhere.zz',
      });
    });

    it.each([
      ['one label', 'Nowhere', 'nowhere'],
      [
        'a path',
        encodeURIComponent('tidepool.zz/shells'),
        'tidepool.zz/shells',
      ],
      ['odd characters', encodeURIComponent('{"$ne":1}'), '{"$ne":1}'],
      ['too long', `${'a'.repeat(300)}.zz`, `${'a'.repeat(300)}.zz`],
    ])(
      'answers the same 404 for an address with %s',
      async (_n, path, address) => {
        await publish(page()).expect(201);
        const response = await request(app.server)
          .get(`/sites/${path}`)
          .expect(404);
        expect(response.body).toMatchObject({
          code: 'no_such_address',
          address,
        });
      },
    );

    it('never answers 500 for a URL that cannot be decoded', async () => {
      const response = await request(app.server).get('/sites/%E0%A4%A');
      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({
        statusCode: 400,
        code: 'bad_request',
      });
    });
  });

  describe('GET /sites', () => {
    it('is an empty list when nothing is published', async () => {
      const response = await request(app.server).get('/sites').expect(200);
      expect(response.body).toEqual([]);
    });

    it('lists sites newest first, without their html', async () => {
      const site = (address: string, day: number) => ({
        address,
        title: `Title of ${address}`,
        html: '<p>x</p>',
        text: 'x',
        authorId: maraId,
        publishedAt: new Date(Date.UTC(2026, 0, day)),
      });
      await app.sites.create([
        site('middle.zz', 2),
        site('newest.zz', 3),
        site('oldest.zz', 1),
      ]);

      const response = await request(app.server).get('/sites').expect(200);

      expect(response.body).toEqual([
        {
          address: 'newest.zz',
          title: 'Title of newest.zz',
          author: { id: maraId, name: 'mara' },
          publishedAt: '2026-01-03T00:00:00.000Z',
        },
        expect.objectContaining({ address: 'middle.zz' }),
        expect.objectContaining({ address: 'oldest.zz' }),
      ]);
    });
  });

  describe('every endpoint', () => {
    it.each([
      ['/people?foo=bar'],
      ['/sites?foo=bar'],
      ['/sites/tidepool.zz?foo=bar'],
      ['/search?Q=tide'],
      ['/search?q=tide&foo=bar'],
      ['/visits?personId=0123456789abcdef01234567&foo=bar'],
    ])('refuses the unknown parameter in GET %s', async (path) => {
      const response = await request(app.server).get(path).expect(400);
      expect(response.body).toMatchObject({
        statusCode: 400,
        code: 'validation_failed',
        details: [expect.stringMatching(/foo|Q/)],
      });
    });

    it('does not refuse a GET for a stray body or content type', async () => {
      await request(app.server)
        .get('/sites')
        .set('Content-Type', 'text/plain')
        .send('stray')
        .expect(200);
      await request(app.server)
        .get('/people')
        .type('form')
        .send({ a: 1 })
        .expect(200);
    });

    it('answers an unknown route with 404 in the usual shape', async () => {
      const response = await request(app.server).get('/nothing').expect(404);
      expect(response.body).toEqual({
        statusCode: 404,
        code: 'not_found',
        message: expect.any(String),
      });
    });

    it('lets the web origin POST JSON', async () => {
      const origin = process.env.WEB_ORIGIN ?? 'http://localhost:3000';
      const preflight = await request(app.server)
        .options('/sites')
        .set('Origin', origin)
        .set('Access-Control-Request-Method', 'POST')
        .set('Access-Control-Request-Headers', 'content-type')
        .expect(204);
      expect(preflight.headers['access-control-allow-origin']).toBe(origin);
      expect(preflight.headers['access-control-allow-methods']).toContain(
        'POST',
      );
      expect(preflight.headers['access-control-allow-headers']).toBe(
        'content-type',
      );

      const response = await publish(page()).set('Origin', origin).expect(201);
      expect(response.headers['access-control-allow-origin']).toBe(origin);
    });
  });
});
