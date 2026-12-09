import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import { E2E_DATABASE, MONGODB_URI } from "./env";

const API_DIR = path.resolve(__dirname, "../../api");

interface MongooseLike {
  createConnection(uri: string): {
    asPromise(): Promise<{ name: string; dropDatabase(): Promise<unknown>; close(): Promise<void> }>;
  };
}

/** Drops the end to end database, and only that one. Uses the API's own driver: the web app has none. */
export async function dropE2eDatabase(): Promise<void> {
  const mongoose = createRequire(path.join(API_DIR, "package.json"))("mongoose") as MongooseLike;
  const connection = await mongoose.createConnection(MONGODB_URI).asPromise();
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
