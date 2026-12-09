import { Types } from 'mongoose';
import request from 'supertest';
import { createTestApp, TestApp } from '../common/test-app.js';

const UNKNOWN_ID = '0123456789abcdef01234567';

describe('deleting visits', () => {
  let app: TestApp;
  let maraId: string;
  let wenId: string;

  /** A visit stored directly, so `at` can be chosen. */
  const visit = async (personId: string, at: string, address = 'a.zz') => {
    const created = await app.visits.create({
      personId: new Types.ObjectId(personId),
      address,
      at: new Date(at),
      via: 'typed',
    });
    return String(created._id);
  };
  const remove = (id: string, query: Record<string, unknown>) =>
    request(app.server).delete(`/visits/${id}`).query(query);
  const clear = (query: Record<string, unknown>) =>
    request(app.server).delete('/visits').query(query);
  const idsOf = async (personId: string): Promise<string[]> => {
    const response = await request(app.server)
      .get('/visits')
      .query({ personId })
      .expect(200);
    return response.body.items.map((item: { id: string }) => item.id);
  };

  beforeAll(async () => {
    app = await createTestApp('visitsdelete');
    maraId = String((await app.people.create({ name: 'mara' }))._id);
    wenId = String((await app.people.create({ name: 'wen' }))._id);
  });
  afterAll(() => app?.close());
  beforeEach(() => app.visits.deleteMany({}));

  describe('DELETE /visits/:id', () => {
    it('deletes one visit of the person, and the second time is a 404', async () => {
      const first = await visit(maraId, '2026-03-14T09:00:00.000Z');
      const second = await visit(maraId, '2026-03-14T10:00:00.000Z');
      expect(await idsOf(maraId)).toEqual([second, first]);

      const response = await remove(first, { personId: maraId }).expect(204);
      expect(response.text).toBe('');
      expect(await idsOf(maraId)).toEqual([second]);

      const again = await remove(first, { personId: maraId }).expect(404);
      expect(again.body).toEqual({
        statusCode: 404,
        code: 'no_such_visit',
        message: expect.any(String),
      });
    });

    it("answers someone else's visit exactly like one that does not exist", async () => {
      const id = await visit(maraId, '2026-03-14T09:00:00.000Z');
      const theirs = await remove(id, { personId: wenId }).expect(404);
      const missing = await remove(UNKNOWN_ID, { personId: wenId }).expect(404);
      expect(theirs.body).toEqual(missing.body);
      expect(theirs.body.code).toBe('no_such_visit');
      const nobody = await remove(id, { personId: UNKNOWN_ID }).expect(404);
      expect(nobody.body).toEqual(missing.body);
      expect(await idsOf(maraId)).toEqual([id]);
    });

    it.each([
      ['a malformed visit id', 'nope', { personId: 'MARA' }],
      ['a malformed personId', UNKNOWN_ID, { personId: 'mara' }],
      ['no personId', UNKNOWN_ID, {}],
      ['an unknown parameter', UNKNOWN_ID, { personId: 'MARA', all: '1' }],
    ])('refuses %s with 400 validation_failed', async (_name, id, query) => {
      const kept = await visit(maraId, '2026-03-14T09:00:00.000Z');
      const response = await remove(id, {
        ...query,
        ...('personId' in query && query.personId === 'MARA'
          ? { personId: maraId }
          : {}),
      }).expect(400);
      expect(response.body).toMatchObject({
        statusCode: 400,
        code: 'validation_failed',
        details: expect.any(Array),
      });
      expect(await idsOf(maraId)).toEqual([kept]);
    });
  });

  describe('DELETE /visits', () => {
    it("clears the person's whole history and nobody else's", async () => {
      await visit(maraId, '2026-03-13T09:00:00.000Z');
      await visit(maraId, '2026-03-14T09:00:00.000Z');
      const wens = await visit(wenId, '2026-03-14T09:00:00.000Z');

      const response = await clear({ personId: maraId }).expect(200);
      expect(response.body).toEqual({ deleted: 2 });
      expect(await idsOf(maraId)).toEqual([]);
      expect(await idsOf(wenId)).toEqual([wens]);

      const again = await clear({ personId: maraId }).expect(200);
      expect(again.body).toEqual({ deleted: 0 });
    });

    it('with day, deletes only the visits of that UTC day', async () => {
      const before = await visit(maraId, '2026-03-13T23:59:59.999Z');
      const start = await visit(maraId, '2026-03-14T00:00:00.000Z');
      const end = await visit(maraId, '2026-03-14T23:59:59.999Z');
      const after = await visit(maraId, '2026-03-15T00:00:00.000Z');
      const wens = await visit(wenId, '2026-03-14T12:00:00.000Z');

      const response = await clear({
        personId: maraId,
        day: '2026-03-14',
      }).expect(200);

      expect(response.body).toEqual({ deleted: 2 });
      const left = await idsOf(maraId);
      expect(left).toEqual([after, before]);
      expect(left).not.toContain(start);
      expect(left).not.toContain(end);
      expect(await idsOf(wenId)).toEqual([wens]);
    });

    it('accepts a leap day', async () => {
      await visit(maraId, '2028-02-29T12:00:00.000Z');
      const response = await clear({ personId: maraId, day: '2028-02-29' });
      expect(response.status).toBe(200);
      expect(response.body).toEqual({ deleted: 1 });
    });

    it.each([
      ['no such day of the month', '2026-02-30'],
      ['a leap day in a common year', '2026-02-29'],
      ['month 13', '2026-13-01'],
      ['day zero', '2026-03-00'],
      ['single digits', '2026-3-4'],
      ['a time', '2026-03-14T00:00:00.000Z'],
      ['slashes', '2026/03/14'],
      ['spaces', ' 2026-03-14'],
      ['a signed year', '+002026-03-14'],
      ['a word', 'today'],
      ['empty', ''],
      ['given twice', ['2026-03-14', '2026-03-15']],
    ])('refuses day with %s', async (_name, day) => {
      const kept = await visit(maraId, '2026-03-14T09:00:00.000Z');
      const response = await clear({ personId: maraId, day }).expect(400);
      expect(response.body.code).toBe('validation_failed');
      expect(await idsOf(maraId)).toEqual([kept]);
    });

    it.each([
      ['no personId', {}],
      ['only a day', { day: '2026-03-14' }],
      ['an empty personId', { personId: '' }],
      ['a malformed personId', { personId: '*' }],
      ['personId given twice', { personId: ['a', 'b'] }],
      ['an unknown parameter', { personId: 'MARA', all: 'true' }],
      ['an operator as personId', { 'personId[$ne]': 'x' }],
    ])('refuses %s with 400 and deletes nothing', async (_name, query) => {
      await visit(maraId, '2026-03-14T09:00:00.000Z');
      await visit(wenId, '2026-03-14T09:00:00.000Z');
      const response = await clear({
        ...query,
        ...('personId' in query && query.personId === 'MARA'
          ? { personId: maraId }
          : {}),
      }).expect(400);
      expect(response.body.code).toBe('validation_failed');
      expect(await app.visits.countDocuments({})).toBe(2);
    });

    it('answers an unknown person like GET /visits does', async () => {
      await visit(maraId, '2026-03-14T09:00:00.000Z');
      const listed = await request(app.server)
        .get('/visits')
        .query({ personId: UNKNOWN_ID })
        .expect(400);
      const cleared = await clear({ personId: UNKNOWN_ID }).expect(400);
      expect(cleared.body).toEqual(listed.body);
      expect(cleared.body.code).toBe('no_such_person');
      expect(await app.visits.countDocuments({})).toBe(1);
    });
  });

  describe('DELETE /visits?since=', () => {
    it('deletes that instant and everything after it, and nothing before', async () => {
      const before = await visit(maraId, '2026-03-14T13:59:59.999Z');
      await visit(maraId, '2026-03-14T14:00:00.000Z');
      await visit(maraId, '2026-03-14T18:00:00.000Z');
      const other = await visit(wenId, '2026-03-14T18:00:00.000Z');
      const response = await clear({
        personId: maraId,
        since: '2026-03-14T14:00:00.000Z',
      }).expect(200);
      expect(response.body).toEqual({ deleted: 2 });
      expect(await idsOf(maraId)).toEqual([before]);
      expect(await idsOf(wenId)).toEqual([other]);
    });

    it.each(['yesterday', '2026-03-14', '2026-03-14T14:00:00', '2026-02-30T00:00:00Z', '', '1'])(
      'refuses since=%j',
      async (since) => {
        const kept = await visit(maraId, '2026-03-14T18:00:00.000Z');
        const response = await clear({ personId: maraId, since }).expect(400);
        expect(response.body.code).toBe('validation_failed');
        expect(await idsOf(maraId)).toEqual([kept]);
      },
    );

    it('refuses day and since together', async () => {
      const kept = await visit(maraId, '2026-03-14T18:00:00.000Z');
      await clear({
        personId: maraId,
        day: '2026-03-14',
        since: '2026-03-14T00:00:00.000Z',
      }).expect(400);
      expect(await idsOf(maraId)).toEqual([kept]);
    });
  });
});
