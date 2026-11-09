import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
for (const file of (process.env.FAKE_FILES ?? '').split(',').filter(Boolean)) {
  const path = join(process.cwd(), file)
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, 'formatted\n')
}
if (process.env.FAKE_REPORT_FILE)
  writeFileSync(process.env.FAKE_REPORT_FILE, 'final')
process.exit(0)
