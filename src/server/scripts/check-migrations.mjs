import { readdir, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const root = new URL('../../../prisma/migrations/', import.meta.url)
for (const entry of await readdir(root, { withFileTypes: true })) {
  if (!entry.isDirectory()) continue
  const path = new URL(`${entry.name}/migration.sql`, root)
  const sql = await readFile(path, 'utf8')
  if (/injected env|dotenv@|◇|\u001b\[/.test(sql))
    throw new Error(`Non-SQL diagnostic output in ${fileURLToPath(path)}`)
}
console.log('Migration diagnostic-output check passed')
