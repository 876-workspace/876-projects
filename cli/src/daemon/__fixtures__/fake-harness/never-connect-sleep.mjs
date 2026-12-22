import { existsSync } from 'node:fs'

// With a release file the worker lives until the test creates it, so the test
// does not race a fixed lifetime on a busy machine.
const release = process.env.FAKE_RELEASE_FILE
if (release) {
  const poll = setInterval(() => {
    if (existsSync(release)) clearInterval(poll)
  }, 20)
} else setTimeout(() => {}, Number(process.env.FAKE_SLEEP_MS ?? 30000))
