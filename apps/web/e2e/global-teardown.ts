import { dropE2eDatabase } from "./database";

export default async function globalTeardown(): Promise<void> {
  await dropE2eDatabase();
}
