import request from 'supertest';
import { isValidAddress, normalizeAddress } from '../../src/common/address.js';
import { htmlToText } from '../../src/common/html-text.js';
import { sanitizeSiteHtml } from '../../src/common/sanitize-html.js';
import { createTestApp, TestApp } from '../../src/common/test-app.js';
import { SeedService } from '../../src/seed/seed.service.js';
import { VISIT_VIA } from '../../src/visits/visit.schema.js';

const linksOf = (html: string) =>
  [...html.matchAll(/href="([^"]+)"/g)].map((match) => match[1]);

describe('seed', () => {
  let app: TestApp;
  let seed: SeedService;

  const snapshot = async () =>
    JSON.stringify({
      people: await app.people.find().sort({ _id: 1 }).lean(),
      sites: await app.sites.find().sort({ _id: 1 }).lean(),
      visits: await app.visits.find().sort({ _id: 1 }).lean(),
    });
  const wipe = () =>
    Promise.all([
      app.people.deleteMany({}),
      app.sites.deleteMany({}),
      app.visits.deleteMany({}),
    ]);

  beforeAll(async () => {
    app = await createTestApp('acceptanceseed');
    seed = new SeedService(app.people, app.sites, app.visits);
  });
  afterAll(() => app?.close());

  describe('the seeded web', () => {
    let sites: Awaited<ReturnType<typeof loadSites>>;
    let visits: Awaited<ReturnType<typeof loadVisits>>;
    let graph: Map<string, string[]>;

    const loadSites = () => app.sites.find().sort({ address: 1 }).lean();
    const loadVisits = () => app.visits.find().sort({ personId: 1, at: 1, _id: 1 }).lean();
    const byPerson = () => {
      const trails = new Map<string, typeof visits>();
      for (const visit of visits) {
        const key = String(visit.personId);
        trails.set(key, [...(trails.get(key) ?? []), visit]);
      }
      return trails;
    };
    const longestWalk = (from: string, seen: Set<string>): number => {
      let best = 0;
      for (const next of graph.get(from) ?? []) {
        if (seen.has(next)) continue;
        best = Math.max(best, 1 + longestWalk(next, new Set([...seen, next])));
      }
      return best;
    };

    beforeAll(async () => {
      await wipe();
      await seed.run();
      sites = await loadSites();
      visits = await loadVisits();
      const live = new Set(sites.map((site) => site.address));
      graph = new Map(
        sites.map((site) => [
          site.address,
          [...new Set(linksOf(site.html).map(normalizeAddress))].filter(
            (link) => live.has(link) && link !== site.address,
          ),
        ]),
      );
    });

    it('has about 10 sites and a handful of people', async () => {
      expect(sites.length).toBeGreaterThanOrEqual(9);
      expect(sites.length).toBeLessThanOrEqual(12);
      const people = await app.people.countDocuments();
      expect(people).toBeGreaterThanOrEqual(3);
      expect(people).toBeLessThanOrEqual(8);
    });

    it('gives every site real prose: at least 80 words in several sentences, and a title', () => {
      for (const site of sites) {
        const words = site.text.split(' ').filter(Boolean);
        expect(words.length, site.address).toBeGreaterThanOrEqual(80);
        expect(site.text.split(/[.!?] /).length, site.address).toBeGreaterThanOrEqual(4);
        expect(site.text).not.toMatch(/lorem ipsum/i);
        expect(site.title.trim().length).toBeGreaterThan(2);
      }
      expect(new Set(sites.map((site) => site.text)).size).toBe(sites.length);
      expect(new Set(sites.map((site) => site.title)).size).toBe(sites.length);
    });

    it('stores every site as publishing would: normalised valid address, sanitised html, plain text', () => {
      for (const site of sites) {
        expect(normalizeAddress(site.address)).toBe(site.address);
        expect(isValidAddress(site.address)).toBe(true);
        expect(sanitizeSiteHtml(site.html)).toBe(site.html);
        expect(htmlToText(site.html)).toBe(site.text);
        expect(site.text).not.toMatch(/<[a-z/]/i);
      }
    });

    it('lets you wander at least 4 steps over real links without revisiting a page, from every site', () => {
      for (const site of sites) {
        expect(
          longestWalk(site.address, new Set([site.address])),
          `from ${site.address}`,
        ).toBeGreaterThanOrEqual(4);
      }
    });

    it('has no site that nothing links to', () => {
      const linked = new Set([...graph.values()].flat());
      for (const site of sites) expect(linked.has(site.address), site.address).toBe(true);
    });

    it('has links to well formed addresses that never existed', () => {
      const live = new Set(sites.map((site) => site.address));
      const dead = sites
        .flatMap((site) => linksOf(site.html).map(normalizeAddress))
        .filter((link) => !live.has(link));
      expect(new Set(dead).size).toBeGreaterThanOrEqual(2);
      for (const link of dead) expect(isValidAddress(link), link).toBe(true);
    });

    it('writes every link as a bare address the browser can follow', () => {
      for (const site of sites) {
        for (const link of linksOf(site.html)) {
          expect(isValidAddress(normalizeAddress(link)), `${site.address} -> ${link}`).toBe(true);
        }
      }
    });

    it('has at least two authors with more than one site, and people who are not authors', async () => {
      const response = await request(app.server).get('/people').expect(200);
      const counts = (response.body as { siteCount: number }[]).map((p) => p.siteCount);
      expect(counts.filter((count) => count > 1).length).toBeGreaterThanOrEqual(2);
      expect(counts.reduce((sum, count) => sum + count, 0)).toBe(sites.length);
    });

    it('has a latest hour of history by several people', () => {
      const latest = Math.max(...visits.map((visit) => visit.at.getTime()));
      const lastHour = visits.filter((visit) => visit.at.getTime() > latest - 75 * 60_000);
      const times = lastHour.map((visit) => visit.at.getTime());
      expect((latest - Math.min(...times)) / 60_000).toBeGreaterThanOrEqual(45);
      expect(new Set(lastHour.map((visit) => String(visit.personId))).size).toBeGreaterThanOrEqual(3);
    });

    it('gives one person a long history: 140 to 180 visits on about 10 days across three weeks, however they arrived, dead ends included', () => {
      const trails = [...byPerson().values()];
      const long = trails.filter((trail) => trail.length > 100);
      expect(long).toHaveLength(1);
      const [trail] = long;
      expect(trail.length).toBeGreaterThanOrEqual(140);
      expect(trail.length).toBeLessThanOrEqual(180);
      const days = new Set(trail.map((visit) => visit.at.toISOString().slice(0, 10)));
      expect(days.size).toBeGreaterThanOrEqual(9);
      expect(days.size).toBeLessThanOrEqual(12);
      const span = (trail[trail.length - 1].at.getTime() - trail[0].at.getTime()) / 86_400_000;
      expect(span).toBeGreaterThanOrEqual(14);
      expect(span).toBeLessThanOrEqual(22);
      expect(new Set(trail.map((visit) => visit.via)).size).toBe(VISIT_VIA.length);
      const nowhere = trail.filter((visit) => !graph.has(visit.address)).length;
      expect(nowhere).toBeGreaterThanOrEqual(3);
      expect(nowhere).toBeLessThanOrEqual(15);
      // Everyone else keeps a history that fits on one screen.
      for (const other of trails) {
        if (other !== trail) expect(other.length).toBeLessThanOrEqual(20);
      }
    });

    it('pages the long history 50 at a time, in order, without a repeat or a gap', async () => {
      const [personId, trail] = [...byPerson().entries()].find(([, t]) => t.length > 100)!;
      const ids: string[] = [];
      let cursor: string | null = null;
      let pages = 0;
      do {
        const page = await request(app.server)
          .get('/visits')
          .query({ personId, ...(cursor ? { cursor } : {}) })
          .expect(200);
        pages++;
        if (pages === 1) expect(page.body.items).toHaveLength(50);
        ids.push(...(page.body.items as { id: string }[]).map((item) => item.id));
        cursor = page.body.nextCursor as string | null;
      } while (cursor);
      expect(pages).toBe(Math.ceil(trail.length / 50));
      expect(ids).toEqual(trail.map((visit) => String(visit._id)).reverse());
    });

    it('uses only the documented via values, back_forward among them', () => {
      for (const visit of visits) expect(VISIT_VIA).toContain(visit.via);
      expect(visits.some((visit) => visit.via === 'back_forward')).toBe(true);
    });

    it('has repeat visits: somebody arrives at the same address more than once', () => {
      const repeats = [...byPerson().values()].filter(
        (trail) => new Set(trail.map((v) => v.address)).size < trail.length,
      );
      expect(repeats.length).toBeGreaterThanOrEqual(1);
    });

    it('has a long trail: at least one run of 5 consecutive link steps, each a real link on the page before', () => {
      const htmlAt = new Map(sites.map((site) => [site.address, site.html]));
      let longest = 0;
      for (const trail of byPerson().values()) {
        let run = 0;
        trail.forEach((visit, index) => {
          if (visit.via !== 'link') {
            run = 0;
            return;
          }
          const previous = trail[index - 1];
          expect(previous, `link step with no page before it: ${visit.address}`).toBeDefined();
          const links = linksOf(htmlAt.get(previous.address) ?? '').map(normalizeAddress);
          expect(links, `${previous.address} -> ${visit.address}`).toContain(visit.address);
          run++;
          longest = Math.max(longest, run);
        });
      }
      expect(longest).toBeGreaterThanOrEqual(5);
    });

    it('only goes back or forward to a page that person had already visited', () => {
      for (const trail of byPerson().values()) {
        trail.forEach((visit, index) => {
          if (visit.via !== 'back_forward') return;
          const earlier = trail.slice(0, index).map((v) => v.address);
          expect(earlier, visit.address).toContain(visit.address);
        });
      }
    });

    it('never has one person arrive at two addresses in the same instant, and nobody starts by following a link', () => {
      for (const trail of byPerson().values()) {
        expect(['typed', 'search', 'history']).toContain(trail[0].via);
        for (let index = 1; index < trail.length; index++) {
          expect(trail[index].at.getTime()).toBeGreaterThan(trail[index - 1].at.getTime());
        }
      }
    });

    it('has one person who has been to nearly every site', () => {
      const widest = Math.max(
        ...[...byPerson().values()].map(
          (trail) =>
            new Set(trail.map((v) => v.address).filter((address) => graph.has(address))).size,
        ),
      );
      expect(widest).toBeGreaterThanOrEqual(sites.length - 1);
    });

    it('has at least one visit to an address where nothing ever was, stored normalised', () => {
      const nowhere = visits.filter((visit) => !graph.has(visit.address));
      expect(nowhere.length).toBeGreaterThanOrEqual(1);
      for (const visit of visits) {
        expect(normalizeAddress(visit.address)).toBe(visit.address);
      }
    });

    it('serves the seeded history over HTTP with titles, and nowhere as exists false', async () => {
      const people = (await request(app.server).get('/people')).body as { id: string }[];
      let total = 0;
      let nowhere = 0;
      for (const person of people) {
        let cursor: string | null = null;
        do {
          const page = await request(app.server)
            .get('/visits')
            .query({ personId: person.id, limit: 100, ...(cursor ? { cursor } : {}) })
            .expect(200);
          for (const item of page.body.items as { address: string; exists: boolean; title: string | null }[]) {
            total++;
            expect(item.exists).toBe(graph.has(item.address));
            if (item.exists) expect(item.title).toEqual(expect.any(String));
            else nowhere++;
          }
          cursor = page.body.nextCursor as string | null;
        } while (cursor);
      }
      expect(total).toBe(visits.length);
      expect(nowhere).toBeGreaterThanOrEqual(1);
    });

    it('is searchable by a word from the body of a seeded page', async () => {
      const word = sites[0].text
        .split(' ')
        .map((w) => w.replace(/[^a-z]/gi, '').toLowerCase())
        .filter((w) => w.length > 7)
        .find((w) => !sites[0].title.toLowerCase().includes(w));
      expect(word).toBeDefined();
      const response = await request(app.server).get('/search').query({ q: word });
      expect(
        (response.body.results as { address: string }[]).map((r) => r.address),
      ).toContain(sites[0].address);
    });
  });

  describe('running it again', () => {
    beforeEach(wipe);

    it('gives byte for byte the same documents on a second run a second later', async () => {
      await seed.run();
      const first = await snapshot();
      await new Promise((resolve) => setTimeout(resolve, 1100));
      await seed.run();
      expect(await snapshot()).toBe(first);
    });

    it('gives the same documents on an empty database whatever the clock and the random numbers say', async () => {
      await seed.run();
      const first = await snapshot();
      await wipe();
      const now = vi.spyOn(Date, 'now').mockReturnValue(Date.UTC(2031, 5, 1));
      const random = vi.spyOn(Math, 'random').mockReturnValue(0.123);
      try {
        await seed.run();
      } finally {
        now.mockRestore();
        random.mockRestore();
      }
      expect(await snapshot()).toBe(first);
    });

    it('never doubles anything when two runs overlap (one of them may fail on a duplicate key and must be run again)', async () => {
      await Promise.allSettled([seed.run(), seed.run()]);
      await seed.run();
      const counts = await seed.run();
      expect(await app.people.countDocuments()).toBe(counts.people);
      expect(await app.sites.countDocuments()).toBe(counts.sites);
      expect(await app.visits.countDocuments()).toBe(counts.visits);
    });

    it('puts back a seeded site and visit that were changed by hand', async () => {
      await seed.run();
      const first = await snapshot();
      await app.sites.updateOne({}, { $set: { title: 'Defaced', html: '<p>x</p>', text: 'x' } });
      await app.visits.updateOne({}, { $set: { address: 'defaced.zz', via: 'typed' } });
      await seed.run();
      expect(await snapshot()).toBe(first);
    });

    it('keeps a site, a visit and a person added through the API', async () => {
      const counts = await seed.run();
      const people = (await request(app.server).get('/people')).body as { id: string }[];
      await request(app.server)
        .post('/sites')
        .send({ address: 'guestbook.zz', title: 'Mine', html: '<p>mine</p>', authorId: people[0].id })
        .expect(201);
      await request(app.server)
        .post('/visits')
        .send({ personId: people[0].id, address: 'guestbook.zz', via: 'typed' })
        .expect(201);
      const before = await request(app.server).get('/sites/guestbook.zz');
      await seed.run();
      const after = await request(app.server).get('/sites/guestbook.zz');
      expect(after.status).toBe(200);
      expect(after.body).toEqual(before.body);
      expect(await app.sites.countDocuments()).toBe(counts.sites + 1);
      expect(await app.visits.countDocuments()).toBe(counts.visits + 1);
    });

    it('replaces a page a user published at a seed address before the first seed: the seed wins and the user page is lost (decisions.md: sites are upserted by address)', async () => {
      await seed.run();
      const seedAddress = (await app.sites.findOne().lean())?.address ?? '';
      await wipe();
      const user = await app.people.create({ name: 'an early visitor' });
      await request(app.server)
        .post('/sites')
        .send({ address: seedAddress, title: 'I was here first', html: '<p>my own page</p>', authorId: String(user._id) })
        .expect(201);
      await seed.run();
      const after = await request(app.server).get(`/sites/${seedAddress}`);
      expect(after.status).toBe(200);
      expect(after.body.title).not.toBe('I was here first');
      expect(after.body.author.name).not.toBe('an early visitor');
      expect(after.body.html).not.toContain('my own page');
    });

    it("uses an existing person's id when their name is a seed name, and still seeds everything", async () => {
      await seed.run();
      const name = (await app.people.findOne().lean())?.name ?? '';
      await wipe();
      const existing = await app.people.create({ name });
      const counts = await seed.run();
      expect(await app.people.countDocuments()).toBe(counts.people);
      const person = await app.people.findOne({ name }).lean();
      expect(String(person?._id)).toBe(String(existing._id));
      const people = (await request(app.server).get('/people')).body as { siteCount: number }[];
      expect(people.reduce((sum, p) => sum + p.siteCount, 0)).toBe(counts.sites);
      const orphans = await app.visits.countDocuments({
        personId: { $nin: (await app.people.find().lean()).map((p) => p._id) },
      });
      expect(orphans).toBe(0);
    });
  });
});
