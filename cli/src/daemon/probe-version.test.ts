import { spawn as nodeSpawn } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { HostEnvironment } from '../env.js'
import { probeHarnessVersion } from './preflight.js'

vi.mock('node:child_process', async (importOriginal) => ({
  ...(await importOriginal<typeof import('node:child_process')>()),
  spawn: vi.fn(),
}))

const dirs: string[] = []
afterEach(async () => {
  await Promise.all(
    dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true }))
  )
})

async function hostFixture(): Promise<HostEnvironment> {
  const homeDir = await mkdtemp(join(tmpdir(), 'agent-runtime-probe-'))
  dirs.push(homeDir)
  return { homeDir, pathDirs: [], platform: 'linux', pathSeparator: ':' }
}

describe('probeHarnessVersion', () => {
  it('probes the Cline CLI version', async () => {
    const env = await hostFixture()
    vi.mocked(nodeSpawn).mockClear()
    await expect(probeHarnessVersion('cline', env)).resolves.toBeNull()
    expect(vi.mocked(nodeSpawn)).toHaveBeenCalledWith(
      'cline',
      ['--version'],
      expect.objectContaining({ stdio: ['ignore', 'pipe', 'pipe'] })
    )
  })

  it('returns null when the probe spawn is unusable', async () => {
    const env = await hostFixture()
    await expect(probeHarnessVersion('claude', env)).resolves.toBeNull()
  })
})
