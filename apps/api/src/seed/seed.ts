import { NestFactory } from '@nestjs/core';
import { SeedCounts, SeedService } from './seed.service.js';
import { SeedModule } from './seed.module.js';

const describe = (counts: SeedCounts) =>
  `${counts.people} people, ${counts.sites} sites, ${counts.visits} visits`;

// `--reset` empties the database first; without it the seed only adds.
const reset = process.argv.includes('--reset');
if (reset && process.env.NODE_ENV === 'production') {
  console.error('Refusing to reset the database when NODE_ENV=production.');
  process.exit(1);
}

const app = await NestFactory.createApplicationContext(SeedModule);
try {
  const seed = app.get(SeedService);
  if (reset) {
    const { removed, written } = await seed.reset();
    console.log(`Removed ${describe(removed)}.`);
    console.log(`Seeded ${describe(written)}.`);
  } else {
    console.log(`Seeded ${describe(await seed.run())}.`);
  }
} finally {
  await app.close();
}
