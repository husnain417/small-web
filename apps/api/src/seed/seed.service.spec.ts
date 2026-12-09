import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import { Test, TestingModule } from '@nestjs/testing';
import { Connection, Model } from 'mongoose';
import { Person } from '../people/person.schema.js';
import { Site } from '../sites/site.schema.js';
import { Visit } from '../visits/visit.schema.js';
import { SEED_PEOPLE, SEED_SITES, SEED_VISITS } from './seed-data.js';
import { SeedModule } from './seed.module.js';
import { SeedService } from './seed.service.js';

const TEST_DB = 'smallweb_test';

describe('SeedService', () => {
  const previousUri = process.env.MONGODB_URI;
  let moduleRef: TestingModule;
  let connection: Connection;
  let people: Model<Person>;
  let sites: Model<Site>;
  let visits: Model<Visit>;
  let seed: SeedService;

  const snapshot = async () => ({
    people: await people.find().sort({ _id: 1 }).lean(),
    sites: await sites.find().sort({ _id: 1 }).lean(),
    visits: await visits.find().sort({ _id: 1 }).lean(),
  });

  const linksOf = (html: string) =>
    [...html.matchAll(/href="([^"]+)"/g)].map((match) => match[1]);

  beforeAll(async () => {
    process.env.MONGODB_URI = `mongodb://localhost:27017/${TEST_DB}`;
    moduleRef = await Test.createTestingModule({
      imports: [SeedModule],
    }).compile();
    connection = moduleRef.get<Connection>(getConnectionToken());
    if (connection.name !== TEST_DB) {
      throw new Error(`Refusing to run against database "${connection.name}"`);
    }
    people = moduleRef.get(getModelToken(Person.name));
    sites = moduleRef.get(getModelToken(Site.name));
    visits = moduleRef.get(getModelToken(Visit.name));
    seed = moduleRef.get(SeedService);
    await Promise.all([
      people.deleteMany({}),
      sites.deleteMany({}),
      visits.deleteMany({}),
    ]);
  });

  afterAll(async () => {
    if (connection?.name === TEST_DB) await connection.dropDatabase();
    await moduleRef?.close();
    if (previousUri === undefined) delete process.env.MONGODB_URI;
    else process.env.MONGODB_URI = previousUri;
  });

  it('writes the same documents on a second run', async () => {
    await seed.run();
    const first = await snapshot();
    expect(first.people).toHaveLength(SEED_PEOPLE.length);
    expect(first.sites).toHaveLength(SEED_SITES.length);
    expect(first.visits).toHaveLength(SEED_VISITS.length);

    await seed.run();
    expect(await snapshot()).toEqual(first);
  });

  it('keeps documents it did not create', async () => {
    const author = await people.create({ name: 'a reviewer' });
    await sites.create({
      address: 'reviewer.zz',
      title: 'Published by hand',
      html: '<p>hello</p>',
      text: 'hello',
      authorId: author._id,
      publishedAt: new Date(0),
    });

    await seed.run();

    expect(await people.countDocuments()).toBe(SEED_PEOPLE.length + 1);
    expect(await sites.countDocuments()).toBe(SEED_SITES.length + 1);
    await sites.deleteOne({ address: 'reviewer.zz' });
    await people.deleteOne({ _id: author._id });
  });

  it('builds the three indexes before it finishes', async () => {
    const siteIndexes = await sites.collection.indexes();
    expect(siteIndexes).toContainEqual(
      expect.objectContaining({ key: { address: 1 }, unique: true }),
    );
    expect(siteIndexes).toContainEqual(
      expect.objectContaining({ weights: { title: 5, text: 1 } }),
    );
    expect(await people.collection.indexes()).toContainEqual(
      expect.objectContaining({ key: { name: 1 }, unique: true }),
    );
    expect(await visits.collection.indexes()).toContainEqual(
      expect.objectContaining({ key: { personId: 1, at: -1, _id: -1 } }),
    );
    // Plus the default _id index, and nothing else.
    expect(siteIndexes).toHaveLength(3);
    expect(await people.collection.indexes()).toHaveLength(2);
    expect(await visits.collection.indexes()).toHaveLength(2);
  });

  it('stores sanitised html, search text, and links to live and dead addresses', async () => {
    const stored = await sites.find().lean();
    const addresses = new Set(stored.map((site) => site.address));
    const links = stored.flatMap((site) => linksOf(site.html));

    for (const site of stored) {
      expect(site.html).toContain('<style>');
      expect(site.html).not.toMatch(/<script|\son\w+=/i);
      expect(site.text.length).toBeGreaterThan(400);
      expect(site.text).not.toMatch(/[<>{}]/);
      expect(linksOf(site.html).some((link) => addresses.has(link))).toBe(true);
    }
    expect(links.filter((link) => !addresses.has(link)).length).toBeGreaterThan(
      2,
    );
  });

  it('has at least two authors with more than one site', async () => {
    const perAuthor = await sites.aggregate<{ count: number }>([
      { $group: { _id: '$authorId', count: { $sum: 1 } } },
      { $match: { count: { $gt: 1 } } },
    ]);
    expect(perAuthor.length).toBeGreaterThanOrEqual(2);
  });

  it('has an hour of history whose link steps follow real links', async () => {
    const stored = await sites.find().lean();
    const linksByAddress = new Map(
      stored.map((site) => [site.address, linksOf(site.html)]),
    );
    const history = await visits.find().sort({ personId: 1, at: 1 }).lean();

    const times = history.map((visit) => visit.at.getTime());
    const span = Math.max(...times) - Math.min(...times);
    expect(span).toBeGreaterThan(50 * 60_000);
    expect(span).toBeLessThanOrEqual(60 * 60_000);

    expect(new Set(history.map((visit) => visit.via)).size).toBe(5);
    expect(history.some((visit) => !linksByAddress.has(visit.address))).toBe(
      true,
    );

    history.forEach((visit, index) => {
      if (visit.via !== 'link') return;
      const previous = history[index - 1];
      expect(previous.personId).toEqual(visit.personId);
      expect(linksByAddress.get(previous.address)).toContain(visit.address);
    });

    const sitesSeenPerPerson = new Map<string, Set<string>>();
    for (const visit of history) {
      if (!linksByAddress.has(visit.address)) continue;
      const key = String(visit.personId);
      sitesSeenPerPerson.set(
        key,
        (sitesSeenPerPerson.get(key) ?? new Set()).add(visit.address),
      );
    }
    const widest = Math.max(
      ...[...sitesSeenPerPerson.values()].map((seen) => seen.size),
    );
    expect(widest).toBeGreaterThanOrEqual(stored.length - 1);
  });
});
