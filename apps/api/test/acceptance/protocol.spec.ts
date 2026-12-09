import request from 'supertest';
import { createTestApp, TestApp } from '../../src/common/test-app.js';

/** Every code `docs/api.md` lists. */
const DOCUMENTED_CODES = [
  'validation_failed',
  'invalid_address',
  'empty_page',
  'no_such_person',
  'invalid_cursor',
  'bad_request',
  'no_such_address',
  'not_found',
  'address_taken',
  'payload_too_large',
  'internal_error',
];
const ALLOWED_KEYS = ['statusCode', 'code', 'message', 'details', 'address'];

describe('protocol and error shape', () => {
  let app: TestApp;
  let mara: string;

  const expectErrorShape = (
    response: { status: number; body: Record<string, unknown>; type?: string },
    label: string,
  ) => {
    expect(response.status, label).toBeGreaterThanOrEqual(400);
    expect(response.status, label).toBeLessThan(500);
    expect(response.body.statusCode, label).toBe(response.status);
    expect(DOCUMENTED_CODES, label).toContain(response.body.code);
    expect(typeof response.body.message, label).toBe('string');
    for (const key of Object.keys(response.body)) {
      expect(ALLOWED_KEYS, `${label}: key ${key}`).toContain(key);
    }
    if ('details' in response.body) {
      expect(response.body.code, label).toBe('validation_failed');
      expect(Array.isArray(response.body.details), label).toBe(true);
    }
  };

  beforeAll(async () => {
    app = await createTestApp('acceptanceprotocol');
    mara = String((await app.people.create({ name: 'mara' }))._id);
  });
  afterAll(() => app?.close());

  it.each([
    ['GET', '/'],
    ['GET', '/site'],
    ['GET', '/sites/a.zz/extra'],
    ['GET', '/people/5eed00010000000000000001'],
    ['GET', '/visits/5eed00030000000000000001'],
    ['GET', '/search/tide'],
    ['GET', '/admin'],
    ['GET', '/.env'],
    ['PUT', '/sites'],
    ['PATCH', '/sites/tidepool.zz'],
    ['DELETE', '/sites'],
    ['POST', '/sites/tidepool.zz'],
    ['POST', '/people'],
    ['DELETE', '/people'],
    ['POST', '/search'],
    ['PUT', '/visits'],
    ['PATCH', '/visits/5eed00030000000000000001'],
  ])('answers %s %s with 404 not_found in the usual shape', async (method, path) => {
    const response = await request(app.server)[
      method.toLowerCase() as 'get' | 'put' | 'patch' | 'delete' | 'post'
    ](path);
    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      statusCode: 404,
      code: 'not_found',
      message: expect.any(String),
    });
  });

  it('a site is not edited or deleted without saying who asks, and never by PATCH', async () => {
    await request(app.server)
      .post('/sites')
      .send({ address: 'keep.zz', title: 'Keep', html: '<p>kept</p>', authorId: mara })
      .expect(201);
    const statuses = { put: 400, patch: 404, delete: 400 } as const;
    for (const method of ['put', 'patch', 'delete'] as const) {
      await request(app.server)
        [method]('/sites/keep.zz')
        .send({ title: 'Changed', html: '<p>changed</p>' })
        .expect(statuses[method]);
    }
    const got = await request(app.server).get('/sites/keep.zz').expect(200);
    expect(got.body).toMatchObject({ title: 'Keep', html: '<p>kept</p>' });
  });

  describe.each([['/sites'], ['/visits']])('POST %s with a bad body', (path) => {
    it.each([
      ['truncated JSON', '{"address": "a.zz"'],
      ['a trailing comma', '{"address": "a.zz",}'],
      ['single quotes', "{'address': 'a.zz'}"],
      ['a bare word', 'undefined'],
      ['JSON null', 'null'],
      ['a JSON string', '"hello"'],
      ['a JSON number', '42'],
      ['an unterminated string with a null byte', '{"address":"a\u0000'],
      ['a byte order mark and junk', '﻿{]'],
    ])('answers %s with 400 bad_request', async (_name, raw) => {
      const response = await request(app.server)
        .post(path)
        .set('Content-Type', 'application/json')
        .send(raw);
      expect(response.status).toBe(400);
      expect(response.body).toEqual({
        statusCode: 400,
        code: 'bad_request',
        message: expect.any(String),
      });
    });

    it.each([
      ['an empty body', ''],
      ['an empty object', '{}'],
      ['an array', '[]'],
      ['an array of objects', '[{"address":"a.zz"}]'],
      ['deep nesting', `${'{"a":'.repeat(500)}1${'}'.repeat(500)}`],
    ])('answers %s with 400 validation_failed', async (_name, raw) => {
      const response = await request(app.server)
        .post(path)
        .set('Content-Type', 'application/json')
        .send(raw);
      expect(response.status).toBe(400);
      expect(response.body.code).toBe('validation_failed');
      expectErrorShape(response, path);
    });

    it.each([['text/plain'], ['application/xml'], ['multipart/form-data; boundary=x']])(
      'does not read a %s body as input',
      async (type) => {
        const response = await request(app.server)
          .post(path)
          .set('Content-Type', type)
          .send(
            `{"address":"ct.zz","title":"T","html":"<p>x</p>","authorId":"${mara}","personId":"${mara}","via":"typed"}`,
          );
        expectErrorShape(response, type);
        expect(await app.sites.countDocuments({ address: 'ct.zz' })).toBe(0);
        expect(await app.visits.countDocuments({ address: 'ct.zz' })).toBe(0);
      },
    );

    it('refuses a form encoded body: request bodies are JSON (docs/api.md), and a form post skips the CORS preflight', async () => {
      const response = await request(app.server)
        .post(path)
        .type('form')
        .send({
          address: 'form.zz',
          title: 'From a form',
          html: '<p>posted by a plain HTML form</p>',
          authorId: mara,
          personId: mara,
          via: 'typed',
        });
      expect(await app.sites.countDocuments({ address: 'form.zz' })).toBe(0);
      expect(await app.visits.countDocuments({ address: 'form.zz' })).toBe(0);
      expectErrorShape(response, 'form');
    });

    it.each([
      ['an unknown charset', { 'Content-Type': 'application/json; charset=bogus' }],
      ['an unknown content encoding', { 'Content-Type': 'application/json', 'Content-Encoding': 'bogus' }],
    ])(
      'answers %s with a code that docs/api.md lists, not the catch all "error"',
      async (_name, headers) => {
        const response = await request(app.server).post(path).set(headers).send('{}');
        expectErrorShape(response, JSON.stringify(headers));
      },
    );
  });

  it.each([
    ['/sites/%E0%A4%A'],
    ['/sites/%'],
    ['/sites/%ZZ'],
    ['/sites/%C0%AF'],
  ])('answers the undecodable or odd URL %s without a 500', async (path) => {
    const response = await request(app.server).get(path);
    expectErrorShape(response, path);
  });

  it.each([
    ['/visits?personId=%E0%A4%A'],
    ['/visits?personId=%00'],
    ['/visits?personId='],
    ['/visits?personId=5eed0001000000000000000'],
    ['/visits?personId=5eed00010000000000000001x'],
    ['/visits?personId=zzzzzzzzzzzzzzzzzzzzzzzz'],
    ['/visits?personId=5eed00010000000000000001%0A'],
    ['/visits?personId[$gt]='],
    ['/visits'],
    [`/visits?personId=${'a'.repeat(5000)}`],
  ])('answers %s with 400 validation_failed', async (path) => {
    const response = await request(app.server).get(path);
    expect(response.status).toBe(400);
    expect(response.body.code).toBe('validation_failed');
    expectErrorShape(response, path);
  });

  it('answers a well formed id nobody has with 400 no_such_person on every endpoint that takes one', async () => {
    const nobody = 'ffffffffffffffffffffffff';
    const responses = [
      await request(app.server).get(`/visits?personId=${nobody}`),
      await request(app.server)
        .post('/visits')
        .send({ personId: nobody, address: 'a.zz', via: 'typed' }),
      await request(app.server)
        .post('/sites')
        .send({ address: 'nobody.zz', title: 'T', html: '<p>x</p>', authorId: nobody }),
    ];
    for (const response of responses) {
      expect(response.status).toBe(400);
      expect(response.body).toEqual({
        statusCode: 400,
        code: 'no_such_person',
        message: expect.any(String),
      });
    }
    expect(await app.sites.countDocuments({ address: 'nobody.zz' })).toBe(0);
  });

  it('does not let another origin read responses, and still answers', async () => {
    const response = await request(app.server)
      .get('/people')
      .set('Origin', 'http://evil.example');
    expect(response.status).toBe(200);
    expect(response.headers['access-control-allow-origin']).not.toBe('*');
    expect(response.headers['access-control-allow-origin']).not.toBe(
      'http://evil.example',
    );
  });

  it('lists people with string ids named id and nothing else', async () => {
    const response = await request(app.server).get('/people').expect(200);
    expect(response.body).toEqual([{ id: mara, name: 'mara', siteCount: expect.any(Number) }]);
  });

  it('answers HEAD on a list route, and refuses operator shaped query strings with a 400, never a 500', async () => {
    await request(app.server).head('/sites').expect(200);
    await request(app.server).get('/sites?limit[$gt]=1&x=y').expect(400);
    await request(app.server).get('/people?name[$ne]=mara').expect(400);
  });
});
