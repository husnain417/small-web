import { Types } from 'mongoose';
import request from 'supertest';
import { createTestApp, TestApp } from '../common/test-app.js';

describe('GET /people', () => {
  let app: TestApp;

  beforeAll(async () => {
    app = await createTestApp('people');
  });
  afterAll(() => app?.close());

  it('is an empty list when there is nobody', async () => {
    const response = await request(app.server).get('/people').expect(200);
    expect(response.body).toEqual([]);
  });

  it('lists people by name with how many sites each has published', async () => {
    const [wen, mara, felix] = await app.people.create([
      { name: 'wen' },
      { name: 'mara' },
      { name: 'felix' },
    ]);
    const site = (address: string, authorId: Types.ObjectId) => ({
      address,
      title: address,
      html: '<p>x</p>',
      text: 'x',
      authorId,
      publishedAt: new Date(0),
    });
    await app.sites.create([
      site('one.zz', mara._id),
      site('two.zz', mara._id),
      site('three.zz', wen._id),
    ]);

    const response = await request(app.server).get('/people').expect(200);

    expect(response.body).toEqual([
      { id: String(felix._id), name: 'felix', siteCount: 0 },
      { id: String(mara._id), name: 'mara', siteCount: 2 },
      { id: String(wen._id), name: 'wen', siteCount: 1 },
    ]);
  });

  it('sorts names without regard to case', async () => {
    await app.people.create([
      { name: 'Zoe' },
      { name: 'adam' },
      { name: 'Ines' },
    ]);
    const response = await request(app.server).get('/people').expect(200);
    expect(
      response.body.map((person: { name: string }) => person.name),
    ).toEqual(['adam', 'felix', 'Ines', 'mara', 'wen', 'Zoe']);
  });
});
