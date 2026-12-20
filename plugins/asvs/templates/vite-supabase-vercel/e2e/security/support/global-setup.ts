import { appOrigin, stackFromEnv } from './stack.ts'
import { setupFixture } from './fixture.ts'

// Runs once before the suite: the made-up households and users, on the local stack only.
export default async function globalSetup() {
  await setupFixture(stackFromEnv(), appOrigin())
}
