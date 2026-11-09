import { writeFileSync } from 'node:fs'
if (process.env.FAKE_REPORT_FILE)
  writeFileSync(process.env.FAKE_REPORT_FILE, 'final')
process.exit(0)
