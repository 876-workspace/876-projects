import { strict as assert } from 'node:assert'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const script = fileURLToPath(new URL('./sync-public.mjs', import.meta.url))
const asset = join(dirname(script), '../assets/providers/openai.svg')

for (const absolute of [false, true]) {
  test(`syncs assets to a ${absolute ? 'absolute' : 'relative'} destination despite INIT_CWD`, () => {
    const directory = mkdtempSync(join(tmpdir(), '876-brand-assets-'))
    try {
      const target = join(directory, 'public')
      const result = spawnSync(
        process.execPath,
        [script, absolute ? target : './public'],
        {
          cwd: directory,
          env: { ...process.env, INIT_CWD: join(directory, 'wrong') },
          encoding: 'utf8',
        }
      )
      assert.equal(result.status, 0, result.stderr)
      assert.deepEqual(
        readFileSync(join(target, 'providers/openai.svg')),
        readFileSync(asset)
      )
    } finally {
      rmSync(directory, { recursive: true, force: true })
    }
  })
}
