import { writeFileSync } from 'node:fs'
if (process.env.FAKE_CONNECT_FILE)
  writeFileSync(process.env.FAKE_CONNECT_FILE, 'connected')
process.exit(0)
