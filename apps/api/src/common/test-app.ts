import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { Connection, Model } from 'mongoose';
import type { App } from 'supertest/types.js';
import { AppModule } from '../app.module.js';
import { Person } from '../people/person.schema.js';
import { Site } from '../sites/site.schema.js';
import { Visit } from '../visits/visit.schema.js';
import { configureApp } from './configure-app.js';

export interface TestApp {
  server: App;
  people: Model<Person>;
  sites: Model<Site>;
  visits: Model<Visit>;
  /** Drops the database and closes the app. */
  close(): Promise<void>;
}

/**
 * The real app, configured as in `main.ts`, on its own empty database
 * `smallweb_test_<name>`. Give every spec file a different `name`: Vitest runs
 * files in parallel. The seed spec owns plain `smallweb_test`.
 */
export async function createTestApp(name: string): Promise<TestApp> {
  if (!/^[a-z]+$/.test(name)) throw new Error(`Bad test app name "${name}"`);
  const database = `smallweb_test_${name}`;
  const previousUri = process.env.MONGODB_URI;
  process.env.MONGODB_URI = `mongodb://localhost:27017/${database}`;

  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>();
  configureApp(app);
  await app.init();

  const connection = moduleRef.get<Connection>(getConnectionToken());
  if (connection.name !== database) {
    throw new Error(`Refusing to run against database "${connection.name}"`);
  }
  const people = moduleRef.get<Model<Person>>(getModelToken(Person.name));
  const sites = moduleRef.get<Model<Site>>(getModelToken(Site.name));
  const visits = moduleRef.get<Model<Visit>>(getModelToken(Visit.name));
  // Leftovers from a run that was killed before it could clean up.
  await Promise.all([
    people.deleteMany({}),
    sites.deleteMany({}),
    visits.deleteMany({}),
  ]);

  return {
    server: app.getHttpServer() as App,
    people,
    sites,
    visits,
    async close() {
      await connection.dropDatabase();
      await app.close();
      if (previousUri === undefined) delete process.env.MONGODB_URI;
      else process.env.MONGODB_URI = previousUri;
    },
  };
}
