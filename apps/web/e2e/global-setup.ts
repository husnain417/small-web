import { dropE2eDatabase, seedE2eDatabase } from "./database";

/** A fresh `smallweb_e2e` for every run: whatever an interrupted run left is dropped, then it is seeded. */
export default async function globalSetup(): Promise<void> {
  await dropE2eDatabase();
  seedE2eDatabase();
}
