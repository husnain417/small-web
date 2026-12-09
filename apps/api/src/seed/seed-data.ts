import type { VisitVia } from '../visits/visit.schema.js';

/**
 * Seed content. Everything here is fixed: ids, names, times. The seed command
 * derives every stored value from this file, so it writes the same documents
 * on every run.
 */

/** All seed times are offsets from this instant (2026-03-14T09:00:00Z). */
export const SEED_BASE_TIME = Date.UTC(2026, 2, 14, 9, 0, 0);

export interface SeedPerson {
  id: string;
  name: string;
}

export interface SeedSite {
  id: string;
  address: string;
  title: string;
  author: string;
  publishedDaysBefore: number;
  html: string;
}

export interface SeedVisit {
  id: string;
  person: string;
  address: string;
  atSeconds: number;
  via: VisitVia;
  /** The page before, on `link` and `back_forward` visits. */
  from?: string;
  /** The words searched, on `search` visits. */
  query?: string;
}

const fixedId = (kind: number, n: number): string =>
  `5eed${kind.toString(16).padStart(4, '0')}${n.toString(16).padStart(16, '0')}`;

export const SEED_PEOPLE: SeedPerson[] = [
  'mara',
  'tobias',
  'ines',
  'wen',
  'felix',
].map((name, index) => ({ id: fixedId(1, index + 1), name }));

const sites: Omit<SeedSite, 'id'>[] = [
  {
    address: 'tidepool.zz',
    title: 'Tidepool Notes',
    author: 'mara',
    publishedDaysBefore: 40,
    html: `<style>
  body { background: #e6f2f1; color: #12343b; font-family: Georgia, serif; }
  .page { max-width: 34em; margin: 2em auto; line-height: 1.6; }
  h1 { color: #0b6e75; border-bottom: 3px double #0b6e75; }
  a { color: #b3541e; }
</style>
<div class="page">
  <h1>Tidepool Notes</h1>
  <p>Twice a day the sea walks out and leaves its furniture behind. On the rocks below the cliff path there are perhaps thirty pools worth kneeling beside, and I have been kneeling beside them for six years. The best hour is the one either side of a low spring tide, when the water is still and the light comes in sideways.</p>
  <p>What you see first is never the interesting part. Limpets sit in their home scars like upturned bowls, and beadlet anemones fold themselves into dark red buttons when the water leaves. Wait five minutes without moving. A shanny will come out from under the ledge, a hermit crab will decide you are a rock, and the whole pool starts again as if you were not there.</p>
  <p>I keep a list in pencil, because ink runs. The list is short and the same names repeat, which is the point: you learn a place by noticing what changed. After the winter storms the coralline crust had been scoured from the upper pools and came back, pink and slow, by midsummer.</p>
  <p>If you walk on past the pools you reach <a href="lighthouse.zz">the lighthouse at Harrow Point</a>. Inland, where the same tide fills the creeks, is <a href="saltmarsh.zz">the salt marsh</a>. I once promised a page about the <a href="kelp-forest.zz">kelp forest</a> beyond the low water mark and have not written it yet.</p>
</div>`,
  },
  {
    address: 'saltmarsh.zz',
    title: 'A Year in the Salt Marsh',
    author: 'mara',
    publishedDaysBefore: 33,
    html: `<style>
  body { background: #f3efe2; color: #3a3a2a; font-family: "Trebuchet MS", sans-serif; }
  .page { max-width: 36em; margin: 2em auto; line-height: 1.55; }
  h1 { font-weight: normal; letter-spacing: 0.08em; text-transform: uppercase; color: #6b7a3a; }
  p.season { border-left: 4px solid #a9b665; padding-left: 1em; }
</style>
<div class="page">
  <h1>A Year in the Salt Marsh</h1>
  <p class="season"><strong>Winter.</strong> The marsh is mostly sky. Brent geese come down in loose lines and graze the eelgrass, and the creeks fill and empty with a sound like someone breathing. The mud is grey, then silver, then grey again. You need boots and you need to know when the tide turns, because the creeks fill from behind you.</p>
  <p class="season"><strong>Spring.</strong> Redshank start shouting from every post. Sea purslane greens up along the creek edges and the first samphire shows as small bright fingers in the bare mud. Nothing here grows tall. Everything that lives on the marsh has made its peace with salt.</p>
  <p class="season"><strong>Summer.</strong> Sea lavender turns the whole upper marsh a soft purple for three weeks. This is when I cut a little samphire, never more than a handful from one patch, and carry it home to pickle. The method is on <a href="fermentation.zz">the jars on the shelf</a>, which is where I learned it.</p>
  <p class="season"><strong>Autumn.</strong> The waders return and the light gets long. I count birds from the sea wall most mornings and the counts go into <a href="birdlog.zz">the morning bird log</a>. For the rockier end of the same shore, see <a href="tidepool.zz">the tidepool notes</a>.</p>
</div>`,
  },
  {
    address: 'birdlog.zz',
    title: 'Morning Bird Log',
    author: 'mara',
    publishedDaysBefore: 21,
    html: `<style>
  body { background: #ffffff; color: #222; font-family: "Courier New", monospace; }
  .page { max-width: 40em; margin: 2em auto; }
  h1 { font-size: 1.3em; background: #222; color: #fff; padding: 0.4em 0.6em; }
  li { margin-bottom: 0.3em; }
</style>
<div class="page">
  <h1>Morning Bird Log</h1>
  <p>Kept from the sea wall, most mornings, between first light and the second cup of tea. Counts are honest but not exact. A flock of dunlin does not hold still to be counted.</p>
  <ul>
    <li>Curlew, 14, feeding along the far creek on a falling tide.</li>
    <li>Redshank, 30 or so, noisy as ever.</li>
    <li>Little egret, 3, standing in the shallows like dropped handkerchiefs.</li>
    <li>Marsh harrier, 1 female, quartering the reedbed for most of an hour.</li>
    <li>Skylark, heard not seen, somewhere above the grazing field.</li>
  </ul>
  <p>The rule of the log is that I write down what I saw and not what I hoped for. Some mornings that is a page of gulls. The quiet mornings matter as much as the good ones, because a list only means something when the dull days are in it too.</p>
  <p>The wall looks over <a href="saltmarsh.zz">the salt marsh</a>, which has its own page. I also listen for owls after dark, usually while standing in the garden with the telescope, and those notes ended up on <a href="nightsky.zz">the night sky page</a>. The barn owl <a href="owl-box.zz">nest box diary</a> is not online any more.</p>
</div>`,
  },
  {
    address: 'sourdough.zz',
    title: 'Sourdough Without Fuss',
    author: 'tobias',
    publishedDaysBefore: 55,
    html: `<style>
  body { background: #fbf4e4; color: #4a3520; font-family: "Palatino Linotype", Palatino, serif; }
  .page { max-width: 33em; margin: 2em auto; line-height: 1.65; }
  h1 { font-size: 2.2em; font-style: italic; color: #8a4b12; }
  .note { background: #f1dfb8; padding: 0.8em 1em; border-radius: 6px; }
</style>
<div class="page">
  <h1>Sourdough Without Fuss</h1>
  <p>Bread needs flour, water, salt and time. Most of what is written about sourdough is about the fifth ingredient, which is worry, and you can leave that out. I have baked two loaves a week for nine years and I have never weighed my starter.</p>
  <p>Feed the starter in the morning with equal parts flour and water. When it has doubled and smells like yoghurt and green apples, it is ready. Mix a spoonful into 500 grams of flour, 350 of water and 10 of salt. Fold the dough four times through the afternoon, shape it in the evening, and leave it in the fridge overnight. Bake it hot in a lidded pot the next morning.</p>
  <p class="note">A dense loaf nearly always means the dough was cold or the starter was tired. Give it a warmer corner and another hour before you change anything else.</p>
  <p>The starter is one culture among several in my kitchen. The others live in <a href="fermentation.zz">jars on the shelf</a>. The herbs and the squash that go beside the bread come from <a href="kitchen-garden.zz">the kitchen garden</a>. I used to buy flour from <a href="flour-mill.zz">the watermill up the valley</a>, but their page has gone.</p>
</div>`,
  },
  {
    address: 'fermentation.zz',
    title: 'Fermentation Notes: Jars on the Shelf',
    author: 'tobias',
    publishedDaysBefore: 47,
    html: `<style>
  body { background: #20261f; color: #e4e8d8; font-family: Verdana, sans-serif; }
  .page { max-width: 35em; margin: 2em auto; line-height: 1.6; }
  h1 { color: #c9e265; }
  h2 { color: #e8a13a; font-size: 1.05em; margin-top: 1.6em; }
  a { color: #8fd0c2; }
</style>
<div class="page">
  <h1>Jars on the Shelf</h1>
  <p>There are eleven jars on the shelf above the sink and all of them are alive. Fermentation is the oldest kitchen trick there is: keep the air out, add enough salt, and let the right bacteria win. The work is mostly waiting.</p>
  <h2>Sauerkraut</h2>
  <p>Shred a cabbage, weigh it, and add two percent of that weight in salt. Squeeze it until it weeps, pack it under its own brine, and leave it for three weeks somewhere cool. It should smell sharp and clean. If it smells of nothing, wait longer.</p>
  <h2>Pickled samphire</h2>
  <p>A neighbour brings me samphire from <a href="saltmarsh.zz">the salt marsh</a> each summer. It is already salty, so it gets a weaker brine, a few peppercorns and a week on the shelf. It keeps its snap and tastes like the tide.</p>
  <h2>Everything else</h2>
  <p>Kimchi in the tall jar, lemons in the square one, and a ginger bug that fizzes when you tap the glass. The bread culture has a page of its own at <a href="sourdough.zz">sourdough without fuss</a>, and nearly everything in the jars was grown in <a href="kitchen-garden.zz">the kitchen garden</a>.</p>
</div>`,
  },
  {
    address: 'kitchen-garden.zz',
    title: 'The Kitchen Garden in October',
    author: 'tobias',
    publishedDaysBefore: 28,
    html: `<style>
  body { background: #eef5e6; color: #263d1f; font-family: Georgia, serif; }
  .page { max-width: 34em; margin: 2em auto; line-height: 1.6; border: 1px solid #9dbb86; padding: 1.5em 2em; background: #fbfdf7; }
  h1 { color: #3f6b2a; text-align: center; }
  em { color: #a0522d; }
</style>
<div class="page">
  <h1>The Kitchen Garden in October</h1>
  <p>October is the month the garden hands in its accounts. The squash are curing on the shed roof, the last tomatoes are ripening in a drawer, and the beans have been left to dry on the poles until they rattle. What is left in the ground is the slow, patient stuff: leeks, kale, parsnips waiting for a frost.</p>
  <p>This is also the month for garlic. I push the cloves in a hand's width apart, pointed end up, and forget about them until June. Nothing else in the garden asks for so little. The cabbages that came out last week are already shredded and salted in <a href="fermentation.zz">the jars on the shelf</a>.</p>
  <p>The empty beds get a thick blanket from the heap, a barrow at a time. I do not dig it in. The worms do that for nothing, and by spring the soil underneath is dark and crumbling. How the heap gets made is written up by a friend at <a href="compost.zz">slow compost</a>, and she is right about nearly all of it.</p>
  <p>A robin follows the barrow all morning, and the goldfinches have found the <em>teasel</em> heads I left standing. The proper counting of birds happens elsewhere, on <a href="birdlog.zz">the morning bird log</a>.</p>
</div>`,
  },
  {
    address: 'compost.zz',
    title: 'Slow Compost',
    author: 'ines',
    publishedDaysBefore: 60,
    html: `<style>
  body { background: #3b2f25; color: #f0e6d6; font-family: "Gill Sans", "Gill Sans MT", sans-serif; }
  .page { max-width: 32em; margin: 2em auto; line-height: 1.7; }
  h1 { font-size: 2.6em; margin-bottom: 0; color: #d9b382; }
  .sub { color: #b79f85; margin-top: 0; font-style: italic; }
  a { color: #f2c14e; }
</style>
<div class="page">
  <h1>Slow Compost</h1>
  <p class="sub">A heap, a year, and very little effort.</p>
  <p>There are people who turn their compost every week and take its temperature. I admire them. My heap gets built in layers through the summer, covered with an old carpet in autumn, and left alone for a year. It has never failed, because rot does not need supervising.</p>
  <p>The only rule that matters is balance. Soft green material, such as kitchen peelings and grass, is wet and rich in nitrogen. Dry brown material, such as straw, torn cardboard and autumn leaves, is mostly carbon. Too much green and the heap turns to slime. Too much brown and it sits there like a filing cabinet. Roughly equal volumes, and it looks after itself.</p>
  <p>Pull the carpet back in winter and you will see white threads running through the lower layers. That is mycelium, and it means fungi are doing the hard part, taking apart the woody bits that bacteria cannot manage. I got curious enough about those threads to start <a href="mushrooms.zz">walking the woods for mushrooms</a>.</p>
  <p>The finished compost goes on a neighbour's beds as well as mine. He writes about it at <a href="kitchen-garden.zz">the kitchen garden in October</a>. For peelings in a flat, there was once a good guide to keeping a <a href="worm-bin.zz">worm bin</a>, though the link seems to be dead now.</p>
</div>`,
  },
  {
    address: 'mushrooms.zz',
    title: 'Mushroom Walks',
    author: 'ines',
    publishedDaysBefore: 18,
    html: `<style>
  body { background: #f4ede4; color: #33291f; font-family: "Book Antiqua", Georgia, serif; }
  .page { max-width: 35em; margin: 2em auto; line-height: 1.6; }
  h1 { color: #7a2e1d; font-variant: small-caps; letter-spacing: 0.05em; }
  .warning { border: 2px solid #7a2e1d; padding: 0.7em 1em; font-weight: bold; }
</style>
<div class="page">
  <h1>Mushroom Walks</h1>
  <p class="warning">Nothing on this page is advice about eating anything. I walk, I look, and I leave them where they are.</p>
  <p>The beech wood above the village is at its best in the two weeks after the first heavy rain of autumn. Go in the morning, walk slowly, and look at the ground about three paces ahead. You will see nothing for ten minutes. Then you will see one, and after that they are everywhere, as if someone had switched them on.</p>
  <p>The part you find is only the fruit. The living thing is underground, a web of threads wrapped around the tree roots, trading water and minerals for sugar. An amethyst deceiver the size of a coin can belong to something older than the path you are standing on. It is the same quiet work I first noticed in <a href="compost.zz">the compost heap</a>, on a much larger scale.</p>
  <p>This month I found fly agaric under the birches, a ring of clouded funnels, and a single stinkhorn that I smelled long before I saw it. Parasols came up in the rough grass beside <a href="kitchen-garden.zz">a friend's kitchen garden</a>. I used to compare notes with a site that collected <a href="spore-prints.zz">spore prints</a>, but it has disappeared.</p>
</div>`,
  },
  {
    address: 'nightsky.zz',
    title: 'Night Sky from a Back Garden',
    author: 'wen',
    publishedDaysBefore: 25,
    html: `<style>
  body { background: #0b1026; color: #d7dcf0; font-family: "Lucida Sans", "Lucida Grande", sans-serif; }
  .page { max-width: 34em; margin: 2em auto; line-height: 1.65; }
  h1 { color: #ffe9a8; font-weight: 300; font-size: 2em; }
  a { color: #9cc4ff; }
  .small { font-size: 0.85em; color: #8e97bd; }
</style>
<div class="page">
  <h1>Night Sky from a Back Garden</h1>
  <p>You do not need a dark mountain. You need a garden chair, a coat, and twenty minutes for your eyes to adjust. I live at the edge of a small town with a street lamp over the fence, and I have still seen the moons of Jupiter, the rings of Saturn and a galaxy two and a half million years away, all from the lawn.</p>
  <p>Start with binoculars and the Moon. Look along the line where light meets shadow, because that is where the craters stand out. Then find Orion in winter and look below the belt for a faint smudge. That smudge is a cloud of gas where stars are being made, and no photograph prepares you for seeing it yourself.</p>
  <p>My telescope is a second-hand reflector with a wobbly mount, and it is enough. The trick is to go out often and for a short time. Ten clear minutes on a Tuesday teach you more than one grand expedition a year. While I wait for the mirror to cool I listen, and most nights there is a tawny owl somewhere behind the houses. A friend keeps better records of that sort of thing on <a href="birdlog.zz">the morning bird log</a>.</p>
  <p>The one bright light I never mind is the beam from <a href="lighthouse.zz">the lighthouse at Harrow Point</a>, sweeping the horizon every ten seconds.</p>
  <p class="small">The local <a href="telescope-club.zz">telescope club</a> page is no longer there, which is a pity.</p>
</div>`,
  },
  {
    address: 'lighthouse.zz',
    title: 'The Lighthouse at Harrow Point',
    author: 'wen',
    publishedDaysBefore: 12,
    html: `<style>
  body { background: #fdfdfb; color: #1c1c1c; font-family: "Times New Roman", serif; }
  .page { max-width: 36em; margin: 2em auto; line-height: 1.6; border-top: 12px solid #c8102e; padding-top: 1em; }
  h1 { font-size: 2.4em; margin-bottom: 0.2em; }
  .facts { background: #f0f0ea; padding: 0.6em 1em; font-family: Arial, sans-serif; font-size: 0.9em; }
</style>
<div class="page">
  <h1>The Lighthouse at Harrow Point</h1>
  <p class="facts">Built 1871. Tower 28 metres. One white flash every ten seconds. Automated 1988.</p>
  <p>Harrow Point is a low finger of rock with a reef running a mile out from its tip, and before the tower was built it took a ship most winters. The lighthouse is plain, white, and banded once in red, and it has stood through every storm since without anyone thinking it remarkable.</p>
  <p>The lens is the part worth climbing for. It is a Fresnel lens, a cage of glass prisms taller than a person, built so that a lamp no brighter than a reading light is gathered into a beam that carries twenty miles. It floats on a bath of mercury and once turned by clockwork, which the keeper wound by hand every two hours through the night.</p>
  <p>There were three keepers and their families here until the light was automated. They grew vegetables behind a wall to keep the salt wind off, kept a weather log, and rowed to the village for flour. The last keeper's daughter still lives nearby and remembers falling asleep to the sound of the mechanism.</p>
  <p>At low tide you can walk from the tower down to the rock pools described on <a href="tidepool.zz">tidepool notes</a>. After dark the headland is one of the better places to see stars, as <a href="nightsky.zz">the night sky page</a> explains. The <a href="harrow-point-museum.zz">Harrow Point museum</a> site has closed.</p>
</div>`,
  },
];

export const SEED_SITES: SeedSite[] = sites.map((site, index) => ({
  id: fixedId(2, index + 1),
  ...site,
}));

type Step = [atSeconds: number, address: string, via: VisitVia, query?: string];

/**
 * The latest hour of browsing, hand written so the walk in the README can be
 * followed. A `link` step follows a link on the page before it, and a `search`
 * step carries words that are in the page it found.
 */
const trails: Record<string, Step[]> = {
  // A long loop along the shore, then a dead link.
  mara: [
    [60, 'tidepool.zz', 'typed'],
    [150, 'saltmarsh.zz', 'link'],
    [300, 'birdlog.zz', 'link'],
    [420, 'nightsky.zz', 'link'],
    [560, 'lighthouse.zz', 'link'],
    [700, 'tidepool.zz', 'link'],
    [760, 'lighthouse.zz', 'back_forward'],
    [820, 'harrow-point-museum.zz', 'link'],
    [850, 'lighthouse.zz', 'back_forward'],
    [900, 'nightsky.zz', 'link'],
  ],
  tobias: [
    [600, 'sourdough.zz', 'typed'],
    [660, 'flour-mill.zz', 'link'],
    [675, 'sourdough.zz', 'back_forward'],
    [780, 'fermentation.zz', 'link'],
    [930, 'kitchen-garden.zz', 'link'],
    [1050, 'compost.zz', 'link'],
    [1200, 'mushrooms.zz', 'search', 'fly agaric'],
    [1500, 'sourdough.zz', 'history'],
    [1620, 'bread-oven.zz', 'typed'],
  ],
  ines: [
    [1300, 'compost.zz', 'search', 'compost heap'],
    [1400, 'mushrooms.zz', 'link'],
    [1520, 'kitchen-garden.zz', 'link'],
    [1650, 'birdlog.zz', 'link'],
    [1800, 'saltmarsh.zz', 'link'],
    [2100, 'compost.zz', 'history'],
    [2160, 'worm-bin.zz', 'link'],
    [2180, 'compost.zz', 'back_forward'],
  ],
  // A long trail from the sky down to the kitchen.
  wen: [
    [2000, 'nightsky.zz', 'typed'],
    [2090, 'lighthouse.zz', 'link'],
    [2200, 'tidepool.zz', 'link'],
    [2330, 'saltmarsh.zz', 'link'],
    [2450, 'fermentation.zz', 'link'],
    [2560, 'sourdough.zz', 'link'],
    [2600, 'fermentation.zz', 'back_forward'],
    [2900, 'nightsky.zz', 'history'],
    [3000, 'birdlog.zz', 'search', 'dunlin'],
  ],
  // Has been nearly everywhere: nine of the ten sites.
  felix: [
    [120, 'lighthouse.zz', 'typed'],
    [260, 'nightsky.zz', 'link'],
    [400, 'birdlog.zz', 'link'],
    [520, 'saltmarsh.zz', 'link'],
    [640, 'tidepool.zz', 'link'],
    [1000, 'sourdough.zz', 'search', 'sourdough starter'],
    [1130, 'kitchen-garden.zz', 'link'],
    [1260, 'compost.zz', 'link'],
    [1380, 'mushrooms.zz', 'link'],
    [1450, 'spore-prints.zz', 'link'],
    [1470, 'mushrooms.zz', 'back_forward'],
    [2400, 'tidepool.zz', 'history'],
    [2520, 'lighthouse.zz', 'link'],
    [3100, 'sourdough.zz', 'history'],
    [3250, 'kitchen-garden.zz', 'link'],
    [3480, 'tidepool.zz', 'history'],
  ],
};

/** Mara's older browsing: [days before the base day, visits that day]. */
const LONG_HISTORY_DAYS: [daysBefore: number, visits: number][] = [
  [20, 14],
  [19, 9],
  [17, 18],
  [15, 12],
  [13, 21],
  [12, 11],
  [9, 16],
  [6, 13],
  [4, 19],
  [2, 17],
];

/** Words a person might search, each found in the text of the page beside it. */
const SEARCHES: [query: string, address: string][] = [
  ['limpets', 'tidepool.zz'],
  ['hermit crab', 'tidepool.zz'],
  ['sea lavender', 'saltmarsh.zz'],
  ['marsh harrier', 'birdlog.zz'],
  ['dense loaf', 'sourdough.zz'],
  ['sauerkraut', 'fermentation.zz'],
  ['garlic', 'kitchen-garden.zz'],
  ['mycelium', 'compost.zz'],
  ['stinkhorn', 'mushrooms.zz'],
  ['orion', 'nightsky.zz'],
  ['fresnel lens', 'lighthouse.zz'],
];

/** mulberry32. The seed is fixed, so the numbers are the same on every run. */
function fixedRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Three weeks of one person's browsing before the base day, long enough that
 * History scrolls, pages and has many days to jump between. It is a walk over
 * the seeded sites, one sitting a day: mostly links that are really on the
 * page, with some typing, searching, reopening from history, and going back
 * and forward along that sitting's own back list. Now and then a link is dead
 * and the only way on is back.
 */
function longHistory(): Omit<SeedVisit, 'id' | 'person'>[] {
  const random = fixedRandom(20260314);
  const below = (n: number) => Math.floor(random() * n);
  const pick = <T>(items: readonly T[]): T => items[below(items.length)];
  const linksOn = new Map(
    sites.map((site) => [
      site.address,
      [...site.html.matchAll(/href="([^"]+)"/g)].map((match) => match[1]),
    ]),
  );
  const live = [...linksOn.keys()];
  const seen: string[] = [];
  const visits: Omit<SeedVisit, 'id' | 'person'>[] = [];

  for (const [daysBefore, count] of LONG_HISTORY_DAYS) {
    // The base time is 09:00, so a sitting starts between 07:00 and 12:00 UTC.
    let atSeconds = -daysBefore * 86_400 - 7200 + below(5 * 3600);
    const backList: string[] = [];
    let position = -1;
    let deadEndToday = false;

    for (let step = 0; step < count; step++) {
      const here: string | undefined = backList[position];
      const elsewhere = (addresses: string[]) =>
        addresses.filter((address) => address !== here);
      const roll = random();
      let visit: Omit<SeedVisit, 'id' | 'person' | 'atSeconds'>;
      let traversal = 0;

      if (here !== undefined && !linksOn.has(here)) {
        // Nothing is here: back to the page with the dead link.
        traversal = -1;
        visit = {
          address: backList[position - 1],
          via: 'back_forward',
          from: here,
        };
      } else if (here !== undefined && roll < 0.6) {
        const links = linksOn.get(here)!;
        const mayDeadEnd: boolean =
          !deadEndToday && step < count - 1 && random() < 0.3;
        const address: string = pick(
          mayDeadEnd ? links : links.filter((link) => linksOn.has(link)),
        );
        deadEndToday ||= !linksOn.has(address);
        visit = { address, via: 'link', from: here };
      } else if (here !== undefined && roll < 0.74 && position > 0) {
        traversal = position < backList.length - 1 && random() < 0.4 ? 1 : -1;
        visit = {
          address: backList[position + traversal],
          via: 'back_forward',
          from: here,
        };
      } else if (roll < 0.84) {
        const [query, address] = pick(
          SEARCHES.filter((search) => search[1] !== here),
        );
        visit = { address, via: 'search', query };
      } else if (roll < 0.92 && elsewhere(seen).length > 0) {
        visit = { address: pick(elsewhere(seen)), via: 'history' };
      } else {
        visit = { address: pick(elsewhere(live)), via: 'typed' };
      }

      if (traversal === 0) {
        backList.length = position + 1;
        backList.push(visit.address);
      }
      position += traversal === 0 ? 1 : traversal;
      if (linksOn.has(visit.address) && !seen.includes(visit.address)) {
        seen.push(visit.address);
      }

      if (step > 0) {
        // A dead end is left quickly; now and then there is a long pause.
        atSeconds +=
          here !== undefined && !linksOn.has(here)
            ? 6 + below(20)
            : 25 + below(240) + (random() < 0.08 ? 600 + below(1800) : 0);
      }
      visits.push({ ...visit, atSeconds });
    }
  }
  return visits;
}

/** The first of the long history's fixed ids, clear of the trails' ids. */
const LONG_HISTORY_FIRST_ID = 0x1000;

export const SEED_VISITS: SeedVisit[] = [
  ...Object.entries(trails)
    .flatMap(([person, steps]) =>
      steps.map(([atSeconds, address, via, query], index) => ({
        person,
        address,
        atSeconds,
        via,
        // Where they were a step earlier: the page with the link, or the page
        // they came back from.
        ...(via === 'link' || via === 'back_forward'
          ? { from: steps[index - 1][1] }
          : {}),
        ...(query === undefined ? {} : { query }),
      })),
    )
    .map((visit, index) => ({ id: fixedId(3, index + 1), ...visit })),
  ...longHistory().map((visit, index) => ({
    id: fixedId(3, LONG_HISTORY_FIRST_ID + index),
    person: 'mara',
    ...visit,
  })),
];
