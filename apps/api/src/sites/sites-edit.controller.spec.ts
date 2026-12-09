import request from 'supertest';
import { createTestApp, TestApp } from '../common/test-app.js';
import { MAX_HTML_BYTES } from './sites.service.js';

const UNKNOWN_ID = '0123456789abcdef01234567';

describe('editing and deleting sites', () => {
  let app: TestApp;
  let maraId: string;
  let wenId: string;

  const publish = (overrides: Record<string, unknown> = {}) =>
    request(app.server)
      .post('/sites')
      .send({
        address: 'tidepool.zz',
        title: 'Tidepool Notes',
        html: '<p>Limpets and anemones.</p>',
        authorId: maraId,
        ...overrides,
      })
      .expect(201);
  const update = (address: string, body: Record<string, unknown>) =>
    request(app.server).put(`/sites/${address}`).send(body);
  const edit = (overrides: Record<string, unknown> = {}) => ({
    title: 'Kelp Notes',
    html: '<p>Bladderwrack and kelp.</p>',
    personId: maraId,
    ...overrides,
  });
  const remove = (address: string, query: Record<string, unknown>) =>
    request(app.server).delete(`/sites/${address}`).query(query);
  const searched = async (q: string): Promise<string[]> => {
    const response = await request(app.server)
      .get('/search')
      .query({ q })
      .expect(200);
    return response.body.results.map(
      (result: { address: string }) => result.address,
    );
  };

  beforeAll(async () => {
    app = await createTestApp('sitesedit');
    maraId = String((await app.people.create({ name: 'mara' }))._id);
    wenId = String((await app.people.create({ name: 'wen' }))._id);
  });
  afterAll(() => app?.close());
  beforeEach(() =>
    Promise.all([app.sites.deleteMany({}), app.visits.deleteMany({})]),
  );

  describe('PUT /sites/:address', () => {
    it('replaces the title and html, sets updatedAt and keeps publishedAt', async () => {
      const published = await publish();
      expect(published.body.updatedAt).toBeNull();
      const before = Date.now();

      const response = await update('tidepool.zz', edit()).expect(200);

      expect(response.body).toEqual({
        address: 'tidepool.zz',
        title: 'Kelp Notes',
        html: '<p>Bladderwrack and kelp.</p>',
        author: { id: maraId, name: 'mara' },
        publishedAt: published.body.publishedAt,
        updatedAt: expect.any(String),
      });
      expect(Date.parse(response.body.updatedAt)).toBeGreaterThanOrEqual(
        before,
      );
      const got = await request(app.server)
        .get('/sites/tidepool.zz')
        .expect(200);
      expect(got.body).toEqual(response.body);
    });

    it('normalises the address in the URL and cannot move the page', async () => {
      await publish();
      const response = await update(
        encodeURIComponent(' HTTP://Tidepool.ZZ/ '),
        edit({ address: 'elsewhere.zz', publishedAt: '2001-01-01T00:00:00Z' }),
      ).expect(200);
      expect(response.body.address).toBe('tidepool.zz');
      expect(await app.sites.countDocuments({})).toBe(1);
      await request(app.server).get('/sites/elsewhere.zz').expect(404);
    });

    it('sanitises the new html and stores its plain text', async () => {
      await publish();
      const response = await update(
        'tidepool.zz',
        edit({
          title: '  Kelp\tNotes  ',
          html: '<p onclick="steal()">Hello <b>crab</b></p><script>steal()</script>',
        }),
      ).expect(200);
      expect(response.body.title).toBe('Kelp Notes');
      expect(response.body.html).toBe('<p>Hello <b>crab</b></p>');
      const stored = await app.sites.findOne({ address: 'tidepool.zz' }).lean();
      expect(stored?.text).toBe('Hello crab');
    });

    it('search finds the new words and no longer the old ones', async () => {
      await publish();
      expect(await searched('limpets')).toEqual(['tidepool.zz']);

      await update('tidepool.zz', edit()).expect(200);

      expect(await searched('bladderwrack')).toEqual(['tidepool.zz']);
      expect(await searched('kelp')).toEqual(['tidepool.zz']);
      expect(await searched('limpets')).toEqual([]);
      expect(await searched('tidepool')).toEqual([]);
    });

    it('refuses someone who is not the author with 403 not_author', async () => {
      await publish();
      const response = await update(
        'tidepool.zz',
        edit({ personId: wenId }),
      ).expect(403);
      expect(response.body).toEqual({
        statusCode: 403,
        code: 'not_author',
        message: expect.any(String),
      });
      const got = await request(app.server).get('/sites/tidepool.zz');
      expect(got.body).toMatchObject({
        title: 'Tidepool Notes',
        updatedAt: null,
      });
    });

    it('answers an unknown or malformed address with 404 no_such_address', async () => {
      for (const address of ['nowhere.zz', 'not-an-address']) {
        const response = await update(address, edit()).expect(404);
        expect(response.body).toMatchObject({
          statusCode: 404,
          code: 'no_such_address',
          address,
        });
      }
    });

    it('answers an unknown person with 400 no_such_person', async () => {
      await publish();
      const response = await update(
        'tidepool.zz',
        edit({ personId: UNKNOWN_ID }),
      ).expect(400);
      expect(response.body.code).toBe('no_such_person');
    });

    it.each([
      ['a malformed personId', { personId: 'mara' }],
      ['a missing personId', { personId: undefined }],
      [
        'an authorId instead of a personId',
        { personId: undefined, authorId: 'x' },
      ],
      ['a blank title', { title: '   ' }],
      ['a missing html', { html: undefined }],
      ['html over the limit', { html: 'a'.repeat(MAX_HTML_BYTES + 1) }],
    ])('refuses %s with 400 validation_failed', async (_name, overrides) => {
      await publish();
      const response = await update('tidepool.zz', edit(overrides)).expect(400);
      expect(response.body).toMatchObject({
        statusCode: 400,
        code: 'validation_failed',
        details: expect.any(Array),
      });
      const stored = await app.sites.findOne({ address: 'tidepool.zz' }).lean();
      expect(stored?.title).toBe('Tidepool Notes');
    });

    it('accepts html of exactly the limit', async () => {
      await publish();
      await update(
        'tidepool.zz',
        edit({ html: 'a'.repeat(MAX_HTML_BYTES) }),
      ).expect(200);
    });

    it('refuses html with nothing left after sanitising with 400 empty_page', async () => {
      await publish();
      const response = await update(
        'tidepool.zz',
        edit({ html: '<script>steal()</script>' }),
      ).expect(400);
      expect(response.body.code).toBe('empty_page');
    });

    it('refuses unknown query parameters, a form body and an empty body', async () => {
      await publish();
      const unknown = await update('tidepool.zz?force=1', edit()).expect(400);
      expect(unknown.body.code).toBe('validation_failed');
      const form = await request(app.server)
        .put('/sites/tidepool.zz')
        .type('form')
        .send(edit())
        .expect(400);
      expect(form.body.code).toBe('bad_request');
      const empty = await request(app.server)
        .put('/sites/tidepool.zz')
        .set('Content-Type', 'application/json')
        .send('')
        .expect(400);
      expect(empty.body.code).toBe('validation_failed');
    });
  });

  describe('DELETE /sites/:address', () => {
    it('deletes the page for its author and frees the address', async () => {
      await publish();
      const response = await remove('tidepool.zz', {
        personId: maraId,
      }).expect(204);
      expect(response.text).toBe('');

      await request(app.server).get('/sites/tidepool.zz').expect(404);
      expect(await searched('limpets')).toEqual([]);
      const again = await remove('tidepool.zz', { personId: maraId });
      expect(again.status).toBe(404);
      expect(again.body.code).toBe('no_such_address');

      const republished = await publish({ title: 'Second', authorId: wenId });
      expect(republished.body).toMatchObject({
        title: 'Second',
        author: { id: wenId, name: 'wen' },
        updatedAt: null,
      });
    });

    it('keeps the visits to it, which then say exists: false', async () => {
      await publish();
      for (const personId of [maraId, wenId]) {
        await request(app.server)
          .post('/visits')
          .send({ personId, address: 'tidepool.zz', via: 'typed' })
          .expect(201);
      }
      await remove('tidepool.zz', { personId: maraId }).expect(204);

      expect(await app.visits.countDocuments({})).toBe(2);
      const history = await request(app.server)
        .get('/visits')
        .query({ personId: wenId })
        .expect(200);
      expect(history.body.items).toEqual([
        expect.objectContaining({
          address: 'tidepool.zz',
          title: null,
          exists: false,
        }),
      ]);
    });

    it('refuses someone who is not the author with 403 not_author', async () => {
      await publish();
      const response = await remove('tidepool.zz', {
        personId: wenId,
      }).expect(403);
      expect(response.body).toEqual({
        statusCode: 403,
        code: 'not_author',
        message: expect.any(String),
      });
      await request(app.server).get('/sites/tidepool.zz').expect(200);
    });

    it('answers an unknown address with 404 and an unknown person with 400', async () => {
      await publish();
      const nowhere = await remove('nowhere.zz', { personId: maraId });
      expect(nowhere.status).toBe(404);
      expect(nowhere.body.code).toBe('no_such_address');
      const nobody = await remove('tidepool.zz', { personId: UNKNOWN_ID });
      expect(nobody.status).toBe(400);
      expect(nobody.body.code).toBe('no_such_person');
    });

    it.each([
      ['no personId', {}],
      ['a malformed personId', { personId: 'mara' }],
      ['personId given twice', { personId: ['a', 'b'] }],
      ['an unknown parameter', { personId: 'MARA', force: '1' }],
    ])('refuses %s with 400 validation_failed', async (_name, query) => {
      await publish();
      const filled = Object.fromEntries(
        Object.entries(query).map(([key, value]) => [
          key,
          value === 'MARA' ? maraId : value,
        ]),
      );
      const response = await remove('tidepool.zz', filled).expect(400);
      expect(response.body.code).toBe('validation_failed');
      await request(app.server).get('/sites/tidepool.zz').expect(200);
    });

    it('ignores a body: the person comes from the query only', async () => {
      await publish();
      await request(app.server)
        .delete('/sites/tidepool.zz')
        .query({ personId: wenId })
        .send({ personId: maraId })
        .expect(403);
    });
  });

  it('lets the web origin PUT and DELETE', async () => {
    const origin = process.env.WEB_ORIGIN ?? 'http://localhost:3000';
    for (const method of ['PUT', 'DELETE']) {
      const preflight = await request(app.server)
        .options('/sites/tidepool.zz')
        .set('Origin', origin)
        .set('Access-Control-Request-Method', method)
        .set('Access-Control-Request-Headers', 'content-type')
        .expect(204);
      expect(preflight.headers['access-control-allow-origin']).toBe(origin);
      expect(preflight.headers['access-control-allow-methods']).toContain(
        method,
      );
    }
  });
});
