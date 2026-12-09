import { Types } from 'mongoose';
import request from 'supertest';
import { createTestApp, TestApp } from '../common/test-app.js';
import {
  afterCursorFilter,
  decodeVisitCursor,
  encodeVisitCursor,
} from './visit-cursor.js';
import { VISIT_VIA, type VisitVia } from './visit.schema.js';

interface Item {
  id: string;
  address: string;
  at: string;
  via: string;
  from: string | null;
  query: string | null;
  title: string | null;
  exists: boolean;
}
interface Page {
  items: Item[];
  nextCursor: string | null;
}

const UNKNOWN_ID = '0123456789abcdef01234567';
const BASE = Date.UTC(2026, 2, 14, 9, 0, 0);

describe('visits', () => {
  let app: TestApp;
  let maraId: string;
  let wenId: string;

  const history = async (query: Record<string, unknown>): Promise<Page> => {
    const response = await request(app.server)
      .get('/visits')
      .query(query)
      .expect(200);
    return response.body;
  };
  /** Follows nextCursor to the end. */
  const allPages = async (personId: string, limit: number): Promise<Page[]> => {
    const pages: Page[] = [];
    let cursor: string | null = null;
    do {
      const page: Page = await history({
        personId,
        limit,
        ...(cursor ? { cursor } : {}),
      });
      pages.push(page);
      cursor = page.nextCursor;
    } while (cursor);
    return pages;
  };
  /** A visit `n` with a fixed id, `seconds` after the base time. */
  const visit = (personId: string, n: number, seconds: number) => ({
    _id: new Types.ObjectId(n.toString(16).padStart(24, '0')),
    personId,
    address: `site-${n}.zz`,
    at: new Date(BASE + seconds * 1000),
    via: 'typed' as VisitVia,
  });

  beforeAll(async () => {
    app = await createTestApp('visits');
    const [mara, wen] = await app.people.create([
      { name: 'mara' },
      { name: 'wen' },
    ]);
    maraId = String(mara._id);
    wenId = String(wen._id);
    await app.sites.create({
      address: 'tidepool.zz',
      title: 'Tidepool Notes',
      html: '<p>x</p>',
      text: 'x',
      authorId: mara._id,
      publishedAt: new Date(0),
    });
  });
  afterAll(() => app?.close());
  beforeEach(() => app.visits.deleteMany({}));

  describe('POST /visits', () => {
    const record = (body: Record<string, unknown>) =>
      request(app.server).post('/visits').send(body);

    it('records a visit and returns it', async () => {
      const before = Date.now();
      const response = await record({
        personId: maraId,
        address: ' HTTP://Tidepool.ZZ/ ',
        via: 'typed',
      }).expect(201);

      expect(response.body).toEqual({
        id: expect.stringMatching(/^[0-9a-f]{24}$/),
        personId: maraId,
        address: 'tidepool.zz',
        at: expect.any(String),
        via: 'typed',
        from: null,
        query: null,
      });
      const at = Date.parse(response.body.at);
      expect(at).toBeGreaterThanOrEqual(before);
      expect(at).toBeLessThanOrEqual(Date.now());
      const stored = await app.visits.findById(response.body.id).lean();
      expect(stored).toMatchObject({ address: 'tidepool.zz', via: 'typed' });
      expect(String(stored?.personId)).toBe(maraId);
    });

    it.each(VISIT_VIA)('accepts via "%s"', async (via) => {
      await record({ personId: maraId, address: 'tidepool.zz', via }).expect(
        201,
      );
    });

    it.each([
      ['an address where nothing is', 'nowhere.zz', 'nowhere.zz'],
      ['an address with a bad shape', 'Not An Address!', 'not an address!'],
      ['a 253 character address', 'a'.repeat(253), 'a'.repeat(253)],
    ])('records a visit to %s', async (_name, address, stored) => {
      const response = await record({
        personId: maraId,
        address,
        via: 'typed',
      }).expect(201);
      expect(response.body.address).toBe(stored);
    });

    it('measures the address once normalised, as publishing does', async () => {
      const long = 'a'.repeat(253);
      const response = await record({
        personId: maraId,
        address: ` HTTPS://${long}/// `,
        via: 'typed',
      }).expect(201);
      expect(response.body.address).toBe(long);
    });

    it('refuses a huge address before normalising it', async () => {
      const started = performance.now();
      const response = await record({
        personId: maraId,
        address: `${'/ '.repeat(200_000)}x`,
        via: 'typed',
      }).expect(400);
      expect(response.body).toMatchObject({
        code: 'validation_failed',
        details: [expect.stringMatching(/^address: /)],
      });
      expect(performance.now() - started).toBeLessThan(1000);
    });

    it('refuses a form encoded body and stores nothing', async () => {
      const response = await request(app.server)
        .post('/visits')
        .type('form')
        .send({ personId: maraId, address: 'tidepool.zz', via: 'typed' })
        .expect(400);
      expect(response.body).toMatchObject({ code: 'bad_request' });
      expect(await app.visits.countDocuments()).toBe(0);
    });

    it('ignores an "at" sent by the client', async () => {
      const response = await record({
        personId: maraId,
        address: 'tidepool.zz',
        via: 'link',
        at: '2001-01-01T00:00:00.000Z',
      }).expect(201);
      expect(response.body.at).not.toBe('2001-01-01T00:00:00.000Z');
    });

    it.each([
      ['a missing personId', { personId: undefined }, 'personId'],
      ['a malformed personId', { personId: 'nope' }, 'personId'],
      ['a personId that is an object', { personId: { $ne: null } }, 'personId'],
      ['a missing address', { address: undefined }, 'address'],
      ['a blank address', { address: '   ' }, 'address'],
      ['an address that is only a scheme', { address: 'http://' }, 'address'],
      [
        'an address over 253 characters',
        { address: 'a'.repeat(254) },
        'address',
      ],
      ['a missing via', { via: undefined }, 'via'],
      ['an unknown via', { via: 'teleport' }, 'via'],
    ])('refuses %s', async (_name, overrides, field) => {
      const response = await record({
        personId: maraId,
        address: 'tidepool.zz',
        via: 'typed',
        ...overrides,
      }).expect(400);

      expect(response.body).toMatchObject({
        statusCode: 400,
        code: 'validation_failed',
        message: expect.any(String),
        details: [expect.stringMatching(new RegExp(`^${field}: `))],
      });
      expect(await app.visits.countDocuments()).toBe(0);
    });

    it('records where a link was followed from, normalised', async () => {
      const response = await record({
        personId: maraId,
        address: 'tidepool.zz',
        via: 'link',
        from: ' HTTP://Saltmarsh.ZZ/ ',
      }).expect(201);

      expect(response.body).toMatchObject({
        via: 'link',
        from: 'saltmarsh.zz',
        query: null,
      });
      const stored = await app.visits.findById(response.body.id).lean();
      expect(stored?.from).toBe('saltmarsh.zz');
      expect(stored).not.toHaveProperty('query');
    });

    it('records the words of a search, trimmed and otherwise as typed', async () => {
      const response = await record({
        personId: maraId,
        address: 'tidepool.zz',
        via: 'search',
        query: '  Low  TIDE <b>$ne</b> ',
      }).expect(201);

      expect(response.body).toMatchObject({
        via: 'search',
        from: null,
        query: 'Low  TIDE <b>$ne</b>',
      });
      const stored = await app.visits.findById(response.body.id).lean();
      expect(stored?.query).toBe('Low  TIDE <b>$ne</b>');
      expect(stored).not.toHaveProperty('from');
    });

    it.each(VISIT_VIA)('accepts a from with via "%s"', async (via) => {
      const response = await record({
        personId: maraId,
        address: 'tidepool.zz',
        via,
        from: 'nowhere.zz',
      }).expect(201);
      expect(response.body.from).toBe('nowhere.zz');
    });

    it('accepts a search with both a from and a query, at their longest', async () => {
      const response = await record({
        personId: maraId,
        address: 'tidepool.zz',
        via: 'search',
        from: `https://${'a'.repeat(253)}/`,
        query: 'q'.repeat(200),
      }).expect(201);
      expect(response.body.from).toBe('a'.repeat(253));
      expect(response.body.query).toBe('q'.repeat(200));
    });

    it('stores neither field when neither is sent', async () => {
      const response = await record({
        personId: maraId,
        address: 'tidepool.zz',
        via: 'search',
      }).expect(201);
      expect(response.body).toMatchObject({ from: null, query: null });
      const stored = await app.visits.findById(response.body.id).lean();
      expect(stored).not.toHaveProperty('from');
      expect(stored).not.toHaveProperty('query');
    });

    it.each([
      ['a from that is a number', { from: 7 }, 'from'],
      ['a from that is null', { from: null }, 'from'],
      ['a from that is an object', { from: { $ne: null } }, 'from'],
      ['an empty from', { from: '' }, 'from'],
      ['a blank from', { from: '   ' }, 'from'],
      ['a from that is only a scheme', { from: 'http://' }, 'from'],
      ['a from over 253 characters', { from: 'a'.repeat(254) }, 'from'],
      ['a huge from', { from: 'a'.repeat(2049) }, 'from'],
      ['a query that is a number', { query: 7 }, 'query'],
      ['a query that is null', { query: null }, 'query'],
      ['a query that is an array', { query: ['tide'] }, 'query'],
      ['an empty query', { query: '' }, 'query'],
      ['a blank query', { query: ' \t ' }, 'query'],
      ['a query over 200 characters', { query: 'q'.repeat(201) }, 'query'],
    ])('refuses %s', async (_name, overrides, field) => {
      const response = await record({
        personId: maraId,
        address: 'tidepool.zz',
        via: 'search',
        ...overrides,
      }).expect(400);

      expect(response.body).toMatchObject({
        statusCode: 400,
        code: 'validation_failed',
        message: expect.any(String),
        details: [expect.stringMatching(new RegExp(`^${field}: `))],
      });
      expect(await app.visits.countDocuments()).toBe(0);
    });

    it.each(VISIT_VIA.filter((via) => via !== 'search'))(
      'refuses a query with via "%s"',
      async (via) => {
        const response = await record({
          personId: maraId,
          address: 'tidepool.zz',
          via,
          query: 'tide',
        }).expect(400);

        expect(response.body).toEqual({
          statusCode: 400,
          code: 'validation_failed',
          message: expect.any(String),
          details: ['query: is only allowed when via is search'],
        });
        expect(await app.visits.countDocuments()).toBe(0);
      },
    );

    it('refuses a person who does not exist', async () => {
      const response = await record({
        personId: UNKNOWN_ID,
        address: 'tidepool.zz',
        via: 'typed',
      }).expect(400);
      expect(response.body).toMatchObject({
        statusCode: 400,
        code: 'no_such_person',
      });
      expect(await app.visits.countDocuments()).toBe(0);
    });
  });

  describe('GET /visits', () => {
    it('is an empty page for a person with no history', async () => {
      expect(await history({ personId: maraId })).toEqual({
        items: [],
        nextCursor: null,
      });
    });

    it("lists one person's visits newest first, with the title of what is there", async () => {
      await app.visits.create([
        { ...visit(maraId, 1, 10), address: 'tidepool.zz', via: 'search' },
        { ...visit(maraId, 2, 20), address: 'nowhere.zz', via: 'link' },
        { ...visit(maraId, 3, 30), address: 'not an address!' },
        { ...visit(wenId, 4, 40), address: 'tidepool.zz' },
      ]);

      const page = await history({ personId: maraId });

      expect(page).toEqual({
        items: [
          {
            id: '000000000000000000000003',
            address: 'not an address!',
            at: '2026-03-14T09:00:30.000Z',
            via: 'typed',
            from: null,
            query: null,
            title: null,
            exists: false,
          },
          {
            id: '000000000000000000000002',
            address: 'nowhere.zz',
            at: '2026-03-14T09:00:20.000Z',
            via: 'link',
            from: null,
            query: null,
            title: null,
            exists: false,
          },
          {
            id: '000000000000000000000001',
            address: 'tidepool.zz',
            at: '2026-03-14T09:00:10.000Z',
            via: 'search',
            from: null,
            query: null,
            title: 'Tidepool Notes',
            exists: true,
          },
        ],
        nextCursor: null,
      });
    });

    it('gives back the from and the query that were recorded', async () => {
      const record = (body: Record<string, unknown>) =>
        request(app.server)
          .post('/visits')
          .send({ personId: maraId, ...body })
          .expect(201);
      await record({ address: 'tidepool.zz', via: 'search', query: ' tide ' });
      await record({
        address: 'saltmarsh.zz',
        via: 'link',
        from: 'Tidepool.zz/',
      });
      await record({
        address: 'tidepool.zz',
        via: 'back_forward',
        from: 'saltmarsh.zz',
      });
      await record({ address: 'nowhere.zz', via: 'typed' });

      const page = await history({ personId: maraId });

      expect(
        page.items.map(({ address, via, from, query }) => ({
          address,
          via,
          from,
          query,
        })),
      ).toEqual([
        { address: 'nowhere.zz', via: 'typed', from: null, query: null },
        {
          address: 'tidepool.zz',
          via: 'back_forward',
          from: 'saltmarsh.zz',
          query: null,
        },
        {
          address: 'saltmarsh.zz',
          via: 'link',
          from: 'tidepool.zz',
          query: null,
        },
        { address: 'tidepool.zz', via: 'search', from: null, query: 'tide' },
      ]);
    });

    it('pages through everything once, in order, when many visits share a time', async () => {
      // 11 visits: 1 to 4 at one instant, 5 to 9 at the next, 10 and 11 apart.
      const seconds = [0, 0, 0, 0, 5, 5, 5, 5, 5, 6, 7];
      await app.visits.create(
        seconds.map((second, index) => visit(maraId, index + 1, second)),
      );
      await app.visits.create(visit(wenId, 99, 5));
      const expected = [11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map(
        (n) => `site-${n}.zz`,
      );

      for (const limit of [1, 2, 3, 4, 11, 12]) {
        const pages = await allPages(maraId, limit);
        const seen = pages.flatMap((page) =>
          page.items.map((item) => item.address),
        );
        expect(seen, `limit ${limit}`).toEqual(expected);
        expect(pages, `limit ${limit}`).toHaveLength(Math.ceil(11 / limit));
        for (const page of pages.slice(0, -1)) {
          expect(page.items).toHaveLength(limit);
        }
      }
    });

    it('has no next page when the last page is exactly full', async () => {
      await app.visits.create([1, 2, 3, 4].map((n) => visit(maraId, n, n)));

      const first = await history({ personId: maraId, limit: 2 });
      expect(first.nextCursor).toEqual(expect.any(String));
      const second = await history({
        personId: maraId,
        limit: 2,
        cursor: first.nextCursor,
      });
      expect(second.items).toHaveLength(2);
      expect(second.nextCursor).toBeNull();
    });

    it('neither skips nor repeats when visits arrive while paging', async () => {
      await app.visits.create([1, 2, 3, 4, 5].map((n) => visit(maraId, n, n)));

      const first = await history({ personId: maraId, limit: 2 });
      for (const address of ['new-one.zz', 'new-two.zz', 'new-three.zz']) {
        await request(app.server)
          .post('/visits')
          .send({ personId: maraId, address, via: 'typed' })
          .expect(201);
      }
      const second = await history({
        personId: maraId,
        limit: 2,
        cursor: first.nextCursor,
      });
      const third = await history({
        personId: maraId,
        limit: 2,
        cursor: second.nextCursor,
      });

      expect(
        [first, second, third].flatMap((page) =>
          page.items.map((item) => item.address),
        ),
      ).toEqual([
        'site-5.zz',
        'site-4.zz',
        'site-3.zz',
        'site-2.zz',
        'site-1.zz',
      ]);
      expect(third.nextCursor).toBeNull();
      // A fresh first page starts with the new visits.
      const fresh = await history({ personId: maraId, limit: 3 });
      expect(fresh.items.map((item) => item.address).sort()).toEqual([
        'new-one.zz',
        'new-three.zz',
        'new-two.zz',
      ]);
    });

    it('accepts a limit with leading zeros', async () => {
      await app.visits.create([1, 2, 3].map((n) => visit(maraId, n, n)));
      const page = await history({ personId: maraId, limit: '002' });
      expect(page.items).toHaveLength(2);
    });

    it('returns 50 by default and at most 100', async () => {
      await app.visits.create(
        Array.from({ length: 101 }, (_, n) => visit(maraId, n + 1, n)),
      );

      const byDefault = await history({ personId: maraId });
      expect(byDefault.items).toHaveLength(50);
      expect(byDefault.nextCursor).toEqual(expect.any(String));
      const most = await history({ personId: maraId, limit: 100 });
      expect(most.items).toHaveLength(100);
      expect(most.nextCursor).toEqual(expect.any(String));
    });

    it('reads a later page straight from the history index, already in order', async () => {
      await app.visits.create(
        Array.from({ length: 30 }, (_, n) => visit(maraId, n + 1, n % 7)),
      );
      await app.visits.create(
        Array.from({ length: 30 }, (_, n) => visit(wenId, n + 100, n % 7)),
      );
      const first = await history({ personId: maraId, limit: 5 });

      const explained = await app.visits
        .find(
          afterCursorFilter(
            new Types.ObjectId(maraId),
            decodeVisitCursor(first.nextCursor ?? ''),
          ),
        )
        .sort({ at: -1, _id: -1 })
        .limit(6)
        .explain('executionStats');
      const { queryPlanner, executionStats } = explained as unknown as {
        queryPlanner: { winningPlan: unknown };
        executionStats: { totalDocsExamined: number };
      };
      const plan = JSON.stringify(queryPlanner.winningPlan);

      expect(plan).toContain('"indexName":"personId_1_at_-1__id_-1"');
      expect(plan).not.toContain('"stage":"SORT"');
      expect(plan).not.toContain('"stage":"COLLSCAN"');
      // It stops after the 6 it needs instead of reading all 25 that remain.
      expect(executionStats.totalDocsExamined).toBeLessThanOrEqual(12);
    });

    it.each([
      ['a missing personId', {}, 'personId'],
      ['a malformed personId', { personId: 'nope' }, 'personId'],
      ['limit 0', { personId: 'MARA', limit: 0 }, 'limit'],
      ['limit 000', { personId: 'MARA', limit: '000' }, 'limit'],
      ['limit 101', { personId: 'MARA', limit: 101 }, 'limit'],
      [
        'a limit that is not a whole number',
        { personId: 'MARA', limit: 2.5 },
        'limit',
      ],
      [
        'a limit that is not a number',
        { personId: 'MARA', limit: 'ten' },
        'limit',
      ],
      ['a limit with an exponent', { personId: 'MARA', limit: '1e1' }, 'limit'],
      ['a limit in hex', { personId: 'MARA', limit: '0x10' }, 'limit'],
      ['a limit with a sign', { personId: 'MARA', limit: '+5' }, 'limit'],
      ['a limit with spaces', { personId: 'MARA', limit: ' 5 ' }, 'limit'],
      ['an empty limit', { personId: 'MARA', limit: '' }, 'limit'],
    ])('refuses %s', async (_name, query, field) => {
      const response = await request(app.server)
        .get('/visits')
        .query(
          'personId' in query && query.personId === 'MARA'
            ? { ...query, personId: maraId }
            : query,
        )
        .expect(400);
      expect(response.body).toMatchObject({
        statusCode: 400,
        code: 'validation_failed',
        details: [expect.stringMatching(new RegExp(`^${field}: `))],
      });
    });

    it.each([
      ['not base64', '!!!'],
      [
        'base64 of something else',
        Buffer.from('{"a":1}').toString('base64url'),
      ],
      ['a cursor with a bad id', Buffer.from('12_nope').toString('base64url')],
    ])('refuses a cursor that is %s', async (_name, cursor) => {
      const response = await request(app.server)
        .get('/visits')
        .query({ personId: maraId, cursor })
        .expect(400);
      expect(response.body).toEqual({
        statusCode: 400,
        code: 'invalid_cursor',
        message: expect.any(String),
      });
    });

    it('refuses a parameter it does not know, such as limit[]', async () => {
      const response = await request(app.server)
        .get(`/visits?personId=${maraId}&limit[]=5`)
        .expect(400);
      expect(response.body).toMatchObject({ code: 'validation_failed' });
      expect(response.body.details).toEqual([
        expect.stringContaining('limit[]'),
      ]);
    });

    it('refuses a person who does not exist', async () => {
      const response = await request(app.server)
        .get('/visits')
        .query({ personId: UNKNOWN_ID })
        .expect(400);
      expect(response.body).toMatchObject({
        statusCode: 400,
        code: 'no_such_person',
      });
    });

    it('accepts a well formed cursor that points past the end', async () => {
      await app.visits.create(visit(maraId, 1, 1));
      const cursor = encodeVisitCursor({
        at: new Date(0),
        id: new Types.ObjectId(UNKNOWN_ID),
      });
      expect(await history({ personId: maraId, cursor })).toEqual({
        items: [],
        nextCursor: null,
      });
    });
  });
});
