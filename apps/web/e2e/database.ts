import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import { E2E_DATABASE, MONGODB_URI } from "./env";

const API_DIR = path.resolve(__dirname, "../../api");

interface CollectionLike {
  insertOne(document: Record<string, unknown>): Promise<{ insertedId: { toString(): string } }>;
  insertMany(documents: Record<string, unknown>[]): Promise<unknown>;
  countDocuments(filter?: Record<string, unknown>): Promise<number>;
}

interface ConnectionLike {
  name: string;
  dropDatabase(): Promise<unknown>;
  close(): Promise<void>;
  collection(name: string): CollectionLike;
}

interface MongooseLike {
  createConnection(uri: string): { asPromise(): Promise<ConnectionLike> };
  Types: { ObjectId: new (id?: string) => unknown };
}

const mongoose = (): MongooseLike => createRequire(path.join(API_DIR, "package.json"))("mongoose") as MongooseLike;

/** Runs `work` on the end to end database, and on no other. */
async function onE2eDatabase<T>(work: (connection: ConnectionLike, driver: MongooseLike) => Promise<T>): Promise<T> {
  const driver = mongoose();
  const connection = await driver.createConnection(MONGODB_URI).asPromise();
  try {
    if (connection.name !== E2E_DATABASE) throw new Error(`Refusing to write to ${connection.name}.`);
    return await work(connection, driver);
  } finally {
    await connection.close();
  }
}

/**
 * Stores a page exactly as given, past the API and so past its sanitiser. This
 * is how the tests put HTML in front of the page view that publishing would
 * never let through, to prove the frame contains it on its own.
 */
export function insertRawSite(site: { address: string; title: string; html: string; authorId: string }): Promise<void> {
  return onE2eDatabase(async (connection, driver) => {
    await connection.collection("sites").insertOne({
      address: site.address,
      title: site.title,
      html: site.html,
      text: "",
      authorId: new driver.Types.ObjectId(site.authorId),
      publishedAt: new Date(),
    });
  });
}

/** Adds a person. The API has no way to: people come from the seed. Returns the id. */
export function insertPerson(name: string): Promise<string> {
  return onE2eDatabase(async (connection) => (await connection.collection("people").insertOne({ name })).insertedId.toString());
}

/** Stores visits made at exact moments, which the API would stamp with the present. */
export function insertVisits(personId: string, visits: { address: string; at: Date; via?: string }[]): Promise<void> {
  return onE2eDatabase(async (connection, driver) => {
    await connection.collection("visits").insertMany(
      visits.map((visit) => ({
        personId: new driver.Types.ObjectId(personId),
        address: visit.address,
        at: visit.at,
        via: visit.via ?? "typed",
      })),
    );
  });
}

/** Drops the end to end database, and only that one. Uses the API's own driver: the web app has none. */
export async function dropE2eDatabase(): Promise<void> {
  const connection = await mongoose().createConnection(MONGODB_URI).asPromise();
  try {
    if (connection.name !== E2E_DATABASE) throw new Error(`Refusing to drop ${connection.name}.`);
    await connection.dropDatabase();
  } finally {
    await connection.close();
  }
}

/** Runs the API's seed (already built by the API web server command) against the end to end database. */
export function seedE2eDatabase(): void {
  execFileSync("node", ["dist/seed/seed.js"], {
    cwd: API_DIR,
    env: { ...process.env, MONGODB_URI },
    stdio: "inherit",
  });
}
