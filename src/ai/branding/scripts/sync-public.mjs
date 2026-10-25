// Copies bundled brand assets into a consuming app's public/ dir so the
// manifest URLs (/<iconKey>.svg) resolve at runtime and offline.
// Usage: node scripts/sync-public.mjs <app-public-dir>
import { copyFileSync, mkdirSync, readdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const rawTarget = process.argv[2]
if (!rawTarget) {
  process.stderr.write(
    '[ai-branding] usage: sync-public.mjs <app-public-dir>\n'
  )
  process.exit(2)
}
const target = resolve(process.cwd(), rawTarget)

let count = 0
for (const category of ['providers', 'models', 'harnesses', 'organizations']) {
  let files
  try {
    files = readdirSync(join(root, 'assets', category))
  } catch {
    continue
  }
  mkdirSync(join(target, category), { recursive: true })
  for (const file of files) {
    if (!file.endsWith('.svg')) continue
    copyFileSync(
      join(root, 'assets', category, file),
      join(target, category, file)
    )
    count += 1
  }
}
process.stdout.write(`[ai-branding] synced ${count} assets to ${target}\n`)
