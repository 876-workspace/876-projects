import {
  chmod,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

import { HARNESS_LAUNCH_PROFILES } from '@876/projects/ai-catalog/seed'
import type { HostEnvironment } from '../env.js'
import { detectTargets, setupTarget } from '../integration/setup.js'
import { registrationStatus } from '../registration.js'
import { runLaunchPreflight } from '../launch.js'
import { syncHarness } from '../sync.js'
import { HARNESS_ADAPTERS } from './adapters.js'

const homes: string[] = []
afterEach(async () => {
  for (const home of homes.splice(0))
    await rm(home, { recursive: true, force: true })
})

async function fixture(): Promise<HostEnvironment> {
  const homeDir = await mkdtemp(join(tmpdir(), 'catalog-harness-'))
  homes.push(homeDir)
  const bin = join(homeDir, 'bin')
  await mkdir(bin)
  return { homeDir, pathDirs: [bin], pathSeparator: ':', platform: 'linux' }
}

describe('catalog harness detection and setup', () => {
  it.each(HARNESS_ADAPTERS)(
    'detects and sets up $id from its installed binary',
    async (adapter) => {
      const env = await fixture()
      const profile = HARNESS_LAUNCH_PROFILES[adapter.id]
      const binary = join(env.pathDirs[0]!, profile.binaries[0]!)
      await writeFile(binary, '#!/bin/sh\nexit 0\n')
      await chmod(binary, 0o755)
      const detection = await adapter.detect(env)
      expect(detection).toMatchObject({
        id: adapter.id,
        installed: true,
        evidence: [binary],
        projectsMcp: 'missing',
      })
      const targets = await detectTargets(env)
      expect(targets.map(({ target }) => target.id)).toEqual([
        profile.hooks?.adapter ?? adapter.id,
      ])
      const result = await setupTarget(targets[0]!.target, env, {
        cli: ['eight76'],
        launch: { command: 'pnpm', args: ['dlx', '@876/projects-mcp'] },
      })
      if (profile.mcp) {
        const path = join(env.homeDir, profile.mcp.paths[0]!)
        expect(result.mcp).toBe('created')
        expect(
          registrationStatus(await readFile(path, 'utf8'), adapter.id)
        ).toBe('registered')
        expect((await adapter.detect(env)).projectsMcp).toBe('registered')
        expect((await syncHarness(env, adapter.id)).action).toBe(
          'already-configured'
        )
      } else {
        expect(result).toEqual({
          id: adapter.id,
          name: adapter.displayName,
          mcp: 'n/a',
          hooks: 'n/a',
          files: [],
        })
        const preflight = await runLaunchPreflight(env, adapter.id, {
          probeVersion: async () => null,
        })
        expect(preflight).toMatchObject({
          ok: true,
          ensured: false,
          steps: expect.arrayContaining([
            expect.objectContaining({
              name: 'projects-mcp',
              detail: expect.stringContaining('process execution only'),
            }),
          ]),
        })
      }
    }
  )

  it('detects binary aliases and refuses incompatible Muse settings', async () => {
    const env = await fixture()
    const binary = join(env.pathDirs[0]!, 'warp-cli')
    await writeFile(binary, '#!/bin/sh\nexit 0\n', { mode: 0o755 })
    expect(
      await HARNESS_ADAPTERS.find((a) => a.id === 'warp')!.detect(env)
    ).toMatchObject({ installed: true, evidence: [binary] })
    const path = join(env.homeDir, '.config/muse/settings.json')
    await mkdir(dirname(path), { recursive: true })
    const before = '{"schema_version":1,"mcp_servers":{"existing":{}}}'
    await writeFile(path, before)
    expect(await syncHarness(env, 'muse')).toMatchObject({
      action: 'failed',
      detail: expect.stringContaining('incompatible legacy MCP key'),
    })
    expect(await readFile(path, 'utf8')).toBe(before)
  })
})
