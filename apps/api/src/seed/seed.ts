import { NestFactory } from '@nestjs/core';
import { SeedModule } from './seed.module.js';
import { SeedService } from './seed.service.js';

const app = await NestFactory.createApplicationContext(SeedModule);
try {
  const counts = await app.get(SeedService).run();
  console.log(
    `Seeded ${counts.people} people, ${counts.sites} sites, ${counts.visits} visits.`,
  );
} finally {
  await app.close();
}
