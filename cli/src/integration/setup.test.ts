import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import type { HostEnvironment } from '../env.js'
import { SETUP_TARGETS, setupTarget } from './setup.js'

let home: string
beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), '876-setup-'))
})
afterEach(async () => {
  await rm(home, { recursive: true, force: true })
})

it('keeps one managed OpenCode plugin and leaves other plugins alone', async () => {
  const older = join(home, '.config/opencode/plugin')
  const current = join(home, '.config/opencode/plugins')
  await mkdir(older, { recursive: true })
  await mkdir(current, { recursive: true })
  await writeFile(join(older, 'eight76.js'), '// Managed by `eight76 setup`. Old.\n')
  await writeFile(join(older, 'npx.js'), "spawn('npx', ['-y', 'x'])\n// npx -y eight76 hook\n")
  await writeFile(join(older, 'mine.js'), 'export const Mine = async () => ({})\n')
  const target = SETUP_TARGETS.find((entry) => entry.id === 'opencode')!

  await setupTarget(target, { homeDir: home } as HostEnvironment, {
    cli: ['eight76'],
    launch: { command: 'eight76-mcp', args: [] },
  })

  expect(await readdir(older)).toEqual(['mine.js'])
  expect(await readdir(current)).toEqual(['eight76.js'])
})
