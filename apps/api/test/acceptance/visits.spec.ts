import { Types } from 'mongoose';
import request from 'supertest';
import { normalizeAddress } from '../../src/common/address.js';
import { createTestApp, TestApp } from '../../src/common/test-app.js';

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const HEX24 = /^[0-9a-f]{24}$/;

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

describe('history', () => {
  let app: TestApp;
  let mara: string;
  let wen: string;

  const record = (body: Record<string, unknown>) =>
    request(app.server).post('/visits').send(body);
  const visit = (overrides: Record<string, unknown> = {}) => ({
    personId: mara,
    address: 'tidepool.zz',
    via: 'typed',
    ...overrides,
  });
  const history = (query: Record<string, unknown>) =>
    request(app.server).get('/visits').query(query);
  const cursorOf = (at: number | string, id: string) =>
    Buffer.from(`${at}_${id}`).toString('base64url');
  const seedVisits = (personId: string, count: number, at?: Date) =>
    app.visits.create(
      Array.from({ length: count }, (_, index) => ({
        personId,
        address: `v${index}.zz`,
        at: at ?? new Date(Date.UTC(2026, 0, 1, 0, index)),
        via: 'link' as const,
      })),
    );
  const walk = async (personId: string, limit: number) => {
    const items: Item[] = [];
    const sizes: number[] = [];
    let cursor: string | null = null;
    for (let guard = 0; guard < 200; guard++) {
      const response = await history({
        personId,
        limit,
        ...(cursor ? { cursor } : {}),
      });
      expect(response.status).toBe(200);
      items.push(...(response.body.items as Item[]));
      sizes.push(response.body.items.length);
      cursor = response.body.nextCursor as string | null;
      if (!cursor) break;
    }
    return { items, sizes };
  };

  beforeAll(async () => {
    app = await createTestApp('acceptancevisits');
    mara = String((await app.people.create({ name: 'mara' }))._id);
    wen = String((await app.people.create({ name: 'wen' }))._id);
  });
  afterAll(() => app?.close());
  beforeEach(async () => {
    await app.visits.deleteMany({});
    await app.sites.deleteMany({});
  });

  describe('POST /visits boundaries', () => {
    it('refuses a 254 character address', async () => {
      const response = await record(visit({ address: 'a'.repeat(254) }));
      expect(response.status).toBe(400);
      expect(response.body.code).toBe('validation_failed');
      expect(response.body.details).toEqual([
        expect.stringMatching(/^address: /),
      ]);
    });

    it('measures the address after trimming: 253 characters inside whitespace pass', async () => {
      const response = await record(
        visit({ address: `  ${'a'.repeat(253)}\n` }),
      );
      expect(response.status).toBe(201);
      expect(response.body.address).toBe('a'.repeat(253));
    });

    const wrong: [string, unknown][] = [
      ['a number', 7],
      ['a boolean', false],
      ['null', null],
      ['an array', ['typed']],
      ['an operator object', { $ne: null }],
    ];
    const cases = ['personId', 'address', 'via'].flatMap((field) =>
      wrong.map(([name, value]) => [field, name, value] as const),
    );
    it.each(cases)('refuses %s that is %s', async (field, _name, value) => {
      const response = await record(visit({ [field]: value }));
      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({
        statusCode: 400,
        code: 'validation_failed',
      });
      expect(response.body.details).toEqual([
        expect.stringMatching(new RegExp(`^${field}: `)),
      ]);
      expect(await app.visits.countDocuments()).toBe(0);
    });

    it.each([['Link'], ['BACK_FORWARD'], ['back-forward'], [' typed'], ['']])(
      'refuses via %j: the list is exact',
      async (via) => {
        const response = await record(visit({ via }));
        expect(response.status).toBe(400);
        expect(response.body.code).toBe('validation_failed');
      },
    );

    it('ignores id, _id and at sent by the client and returns exactly the documented fields', async () => {
      const response = await record(
        visit({
          id: '5eed00030000000000000001',
          _id: '5eed00030000000000000001',
          at: '1999-01-01T00:00:00.000Z',
          title: 'x',
        }),
      );
      expect(response.status).toBe(201);
      expect(Object.keys(response.body).sort()).toEqual([
        'address',
        'at',
        'from',
        'id',
        'personId',
        'query',
        'via',
      ]);
      expect(response.body.id).toMatch(HEX24);
      expect(response.body.id).not.toBe('5eed00030000000000000001');
      expect(response.body.at).toMatch(ISO);
      expect(response.body.at.startsWith('1999')).toBe(false);
    });

    it('records hostile and odd addresses as plain strings without a 500', async () => {
      for (const address of [
        '<script>alert(1)</script>',
        '{"$ne":null}',
        'a.zz\u0000',
        '🌊.zz',
        'tidepool.zz:80/path?x=1#y',
        '../../etc/passwd',
      ]) {
        const response = await record(visit({ address }));
        expect(response.status, address).toBe(201);
      }
      const page = await history({ personId: mara });
      expect(page.status).toBe(200);
      expect(page.body.items).toHaveLength(6);
      expect(page.body.items.every((item: Item) => !item.exists)).toBe(true);
    });

    it.each([
      ['two schemes', 'http://http://tidepool.zz'],
      ['a space between trailing slashes', 'tidepool.zz/ /'],
    ])(
      'always stores a fully normalised address, even for %s (data model: "Always stored normalised")',
      async (_name, address) => {
        const response = await record(visit({ address }));
        expect(response.status).toBe(201);
        const stored = await app.visits.findOne().lean();
        expect(normalizeAddress(stored?.address ?? '')).toBe(stored?.address);
      },
    );
  });

  describe('visits to nowhere', () => {
    it('records a visit to an address that never existed and lists it with exists false and a null title', async () => {
      await record(visit({ address: 'Nowhere.ZZ/', via: 'link' })).expect(201);
      const page = await history({ personId: mara });
      expect(page.body.items).toEqual([
        {
          id: expect.stringMatching(HEX24),
          address: 'nowhere.zz',
          at: expect.stringMatching(ISO),
          via: 'link',
          from: null,
          query: null,
          title: null,
          exists: false,
        },
      ]);
    });

    it('shows the title once somebody publishes at the address afterwards', async () => {
      await record(visit({ address: 'later.zz' })).expect(201);
      await request(app.server)
        .post('/sites')
        .send({
          address: 'LATER.zz',
          title: 'Now it exists',
          html: '<p>hello</p>',
          authorId: wen,
        })
        .expect(201);
      const page = await history({ personId: mara });
      expect(page.body.items[0]).toMatchObject({
        address: 'later.zz',
        title: 'Now it exists',
        exists: true,
      });
    });

    it('records back and forward arrivals as their own visits, repeats included', async () => {
      for (const [address, via] of [
        ['a.zz', 'typed'],
        ['b.zz', 'link'],
        ['a.zz', 'back_forward'],
        ['b.zz', 'back_forward'],
      ]) {
        await record(visit({ address, via })).expect(201);
      }
      const page = await history({ personId: mara });
      expect(
        page.body.items.map((item: Item) => [item.address, item.via]),
      ).toEqual([
        ['b.zz', 'back_forward'],
        ['a.zz', 'back_forward'],
        ['b.zz', 'link'],
        ['a.zz', 'typed'],
      ]);
    });
  });

  describe('GET /visits limit', () => {
    it.each([['1'], ['100'], ['50']])('accepts limit %s', async (limit) => {
      await seedVisits(mara, 3);
      const response = await history({ personId: mara, limit });
      expect(response.status).toBe(200);
      expect(response.body.items).toHaveLength(Math.min(3, Number(limit)));
    });

    it.each([
      ['0'],
      ['101'],
      ['-1'],
      ['1.5'],
      ['abc'],
      [''],
      ['NaN'],
      ['Infinity'],
      ['1,2'],
      ['99999999999999999999'],
    ])('refuses limit %j with validation_failed', async (limit) => {
      const response = await history({ personId: mara, limit });
      expect(response.status).toBe(400);
      expect(response.body.code).toBe('validation_failed');
      expect(response.body.details.length).toBeGreaterThan(0);
      for (const detail of response.body.details as string[]) {
        expect(detail).toMatch(/^limit: /);
      }
    });

    it('never returns more than 100 items however the limit is spelled', async () => {
      await seedVisits(mara, 120);
      for (const limit of ['1e2', '0x64', ' 100 ', '+100', '100.0']) {
        const response = await history({ personId: mara, limit });
        expect([200, 400]).toContain(response.status);
        if (response.status === 200) {
          expect(response.body.items.length).toBeLessThanOrEqual(100);
        }
      }
    });

    it('refuses a repeated personId, limit or cursor', async () => {
      for (const query of [
        `personId=${mara}&personId=${wen}`,
        `personId=${mara}&limit=1&limit=2`,
        `personId=${mara}&cursor=a&cursor=b`,
      ]) {
        const response = await request(app.server).get(`/visits?${query}`);
        expect(response.status, query).toBe(400);
        expect(response.body.code).toBe('validation_failed');
      }
    });

    it.each([
      ['personId[$ne]='],
      ['personId[$gt]='],
      ['personId[]=x'],
      ['personId[$regex]=.*'],
      ['personId=%7B%22%24ne%22%3Anull%7D'],
    ])('refuses the operator shaped query %s', async (query) => {
      await seedVisits(mara, 2);
      const response = await request(app.server).get(`/visits?${query}`);
      expect(response.status).toBe(400);
      expect(response.body.code).toBe('validation_failed');
      expect(response.body).not.toHaveProperty('items');
    });
  });

  describe('paging', () => {
    it('has a next page of exactly one when there are limit + 1 visits', async () => {
      await seedVisits(mara, 6);
      const { items, sizes } = await walk(mara, 5);
      expect(sizes).toEqual([5, 1]);
      expect(new Set(items.map((item) => item.id)).size).toBe(6);
    });

    it('pages 40 visits recorded at once over HTTP without a skip or a repeat, newest first', async () => {
      const responses = await Promise.all(
        Array.from({ length: 40 }, (_, index) =>
          record(visit({ address: `burst${index}.zz`, via: 'link' })),
        ),
      );
      expect(responses.every((response) => response.status === 201)).toBe(true);
      const { items, sizes } = await walk(mara, 7);
      expect(sizes).toEqual([7, 7, 7, 7, 7, 5]);
      expect(new Set(items.map((item) => item.id)).size).toBe(40);
      expect(new Set(items.map((item) => item.address)).size).toBe(40);
      for (let index = 1; index < items.length; index++) {
        const previous = items[index - 1];
        const current = items[index];
        const ordered =
          previous.at > current.at ||
          (previous.at === current.at && previous.id > current.id);
        expect(ordered, `${previous.at} then ${current.at}`).toBe(true);
      }
    });

    it('does not show a visit recorded in the same millisecond as the cursor on a later page, and shows it on a fresh first page', async () => {
      const at = new Date('2026-01-01T00:00:00.000Z');
      await seedVisits(mara, 4, at);
      const first = await history({ personId: mara, limit: 2 });
      const seen = (first.body.items as Item[]).map((item) => item.id);
      // Same instant, newer id: sorts before everything already served.
      const late = await app.visits.create({
        personId: mara,
        address: 'late.zz',
        at,
        via: 'typed',
      });
      const second = await history({
        personId: mara,
        limit: 2,
        cursor: first.body.nextCursor,
      });
      const rest = (second.body.items as Item[]).map((item) => item.id);
      expect(rest).toHaveLength(2);
      expect(second.body.nextCursor).toBeNull();
      expect(new Set([...seen, ...rest]).size).toBe(4);
      expect(rest).not.toContain(String(late._id));
      const fresh = await history({ personId: mara, limit: 1 });
      expect(fresh.body.items[0].id).toBe(String(late._id));
    });

    it("never shows another person's visits, with or without a cursor taken from them", async () => {
      await seedVisits(mara, 5);
      await seedVisits(wen, 5);
      const maraIds = new Set(
        (await app.visits.find({ personId: mara }).lean()).map((v) =>
          String(v._id),
        ),
      );
      const maraFirst = await history({ personId: mara, limit: 2 });
      const crossed = await history({
        personId: wen,
        limit: 100,
        cursor: maraFirst.body.nextCursor,
      });
      expect(crossed.status).toBe(200);
      expect(crossed.body.items.length).toBeGreaterThan(0);
      for (const item of crossed.body.items as Item[]) {
        expect(maraIds.has(item.id)).toBe(false);
      }
      const all = await walk(wen, 2);
      expect(all.items).toHaveLength(5);
      expect(all.items.some((item) => maraIds.has(item.id))).toBe(false);
    });

    it('reads the first page from the history index without sorting and without scanning past limit + 1', async () => {
      await seedVisits(mara, 30);
      await seedVisits(wen, 30);
      const plan = await app.visits
        .find({ personId: new Types.ObjectId(mara) })
        .sort({ at: -1, _id: -1 })
        .limit(6)
        .explain('executionStats');
      const text = JSON.stringify(plan);
      expect(text).toContain('personId_1_at_-1__id_-1');
      expect(text).not.toContain('"SORT"');
      expect(text).not.toContain('COLLSCAN');
      const stats = (plan as unknown as { executionStats: { totalDocsExamined: number; totalKeysExamined: number } }).executionStats;
      expect(stats.totalDocsExamined).toBeLessThanOrEqual(6);
      expect(stats.totalKeysExamined).toBeLessThanOrEqual(7);
    });
  });

  describe('cursors', () => {
    const real = async () => {
      await seedVisits(mara, 5);
      const first = await history({ personId: mara, limit: 2 });
      return first.body.nextCursor as string;
    };

    it.each([
      ['truncated by four characters', (c: string) => c.slice(0, -4)],
      ['missing its first character', (c: string) => c.slice(1)],
      ['doubled', (c: string) => c + c],
      ['reversed', (c: string) => [...c].reverse().join('')],
    ])('refuses a real cursor that is %s', async (_name, tamper) => {
      const response = await history({
        personId: mara,
        cursor: tamper(await real()),
      });
      expect(response.status).toBe(400);
      expect(response.body).toEqual({
        statusCode: 400,
        code: 'invalid_cursor',
        message: expect.any(String),
      });
    });

    it.each([
      ['a 16 digit time', cursorOf('1'.repeat(16), 'a'.repeat(24))],
      ['a negative time', cursorOf(-5, 'a'.repeat(24))],
      ['a fractional time', cursorOf('1.5', 'a'.repeat(24))],
      ['an exponent time', cursorOf('1e5', 'a'.repeat(24))],
      ['an id in capitals', cursorOf(1, 'A'.repeat(24))],
      ['a 23 character id', cursorOf(1, 'a'.repeat(23))],
      ['an operator object', cursorOf('{"$gt":0}', 'a'.repeat(24))],
      ['a trailing newline inside', cursorOf(1, `${'a'.repeat(24)}\n`)],
      ['binary', Buffer.from([0, 255, 254, 1]).toString('base64url')],
    ])('refuses a forged cursor with %s', async (_name, cursor) => {
      const response = await history({ personId: mara, cursor });
      expect(response.status).toBe(400);
      expect(response.body.code).toBe('invalid_cursor');
    });

    it('refuses a cursor over 200 characters before decoding it', async () => {
      const response = await history({
        personId: mara,
        cursor: 'A'.repeat(5000),
      });
      expect(response.status).toBe(400);
      expect(response.body.code).toBe('validation_failed');
    });

    it('accepts the largest time a cursor can carry without a 500', async () => {
      await seedVisits(mara, 2);
      const response = await history({
        personId: mara,
        cursor: cursorOf('9'.repeat(15), 'f'.repeat(24)),
      });
      expect(response.status).toBe(200);
      expect(response.body.items).toHaveLength(2);
    });

    it.each([
      ['punctuation appended', (c: string) => `${c}!!!`],
      ['padding appended', (c: string) => `${c}==`],
      ['a space inside', (c: string) => `${c.slice(0, 5)} ${c.slice(5)}`],
    ])(
      'refuses a real cursor with %s: only cursors this API issued are valid (docs: invalid_cursor when "the cursor did not come from this API")',
      async (_name, tamper) => {
        const response = await history({
          personId: mara,
          cursor: tamper(await real()),
        });
        expect(response.status).toBe(400);
        expect(response.body.code).toBe('invalid_cursor');
      },
    );
  });

  describe('shape', () => {
    it('returns exactly the documented item fields, string ids and ISO times, and no _id or personId', async () => {
      await record(visit()).expect(201);
      const page = await history({ personId: mara });
      expect(Object.keys(page.body).sort()).toEqual(['items', 'nextCursor']);
      expect(Object.keys(page.body.items[0]).sort()).toEqual([
        'address',
        'at',
        'exists',
        'from',
        'id',
        'query',
        'title',
        'via',
      ]);
      expect(page.body.items[0].id).toMatch(HEX24);
      expect(page.body.items[0].at).toMatch(ISO);
    });

    it('accepts a personId in capitals', async () => {
      await record(visit({ personId: mara.toUpperCase() })).expect(201);
      const page = await history({ personId: mara.toUpperCase() });
      expect(page.status).toBe(200);
      expect(page.body.items).toHaveLength(1);
    });
  });
});
