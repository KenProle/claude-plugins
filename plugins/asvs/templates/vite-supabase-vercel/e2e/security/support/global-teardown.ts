import { cleanupFixture } from './fixture.ts'
import { stackFromEnv } from './stack.ts'

// Runs once after the suite: takes the made-up households and users out of the local database.
export default async function globalTeardown() {
  await cleanupFixture(stackFromEnv())
}
