import { join } from 'node:path'

import {
  HARNESS_LAUNCH_PROFILES,
  SEED_HARNESSES,
} from '@876/projects/ai-catalog/seed'

import type { HostEnvironment } from '../env.js'
import type { HarnessAdapter, HarnessId, HarnessMcpState } from '../harness.js'
import { registrationStatus } from '../registration.js'
import { fileExists, findBinary, readTextFile } from './shared.js'

export function harnessConfigPaths(
  env: HostEnvironment,
  id: HarnessId
): string[] {
  const paths = (HARNESS_LAUNCH_PROFILES[id].mcp?.paths ?? []).map((path) =>
    join(env.homeDir, path)
  )
  if (id === 'cline') {
    const root =
      env.platform === 'darwin'
        ? ['Library', 'Application Support']
        : env.platform === 'win32'
          ? ['AppData', 'Roaming']
          : ['.config']
    paths.push(
      join(
        env.homeDir,
        ...root,
        'Code',
        'User',
        'globalStorage',
        'saoudrizwan.claude-dev',
        'settings',
        'cline_mcp_settings.json'
      )
    )
  }
  return paths
}

export const HARNESS_ADAPTERS: readonly HarnessAdapter[] = Object.values(
  HARNESS_LAUNCH_PROFILES
).map((profile) => ({
  id: profile.id,
  displayName: SEED_HARNESSES.find(
    (harness) => harness.launchProfile?.id === profile.id
  )!.name,
  async detect(env) {
    const id = profile.id
    const configPaths = harnessConfigPaths(env, id)
    const binary = await findBinary(env, profile.binaries)
    const evidence = binary ? [binary] : []
    for (const path of configPaths)
      if (await fileExists(path)) evidence.push(path)
    const installed = evidence.length > 0
    let projectsMcp: HarnessMcpState = installed ? 'missing' : 'not-installed'
    let detail: string | undefined
    for (const path of configPaths) {
      if (!(await fileExists(path))) continue
      const text = await readTextFile(path)
      projectsMcp = text === null ? 'unreadable' : registrationStatus(text, id)
      if (projectsMcp !== 'missing') {
        detail = projectsMcp === 'registered' ? undefined : path
        break
      }
    }
    return {
      id,
      displayName: this.displayName,
      installed,
      evidence,
      configPaths,
      projectsMcp,
      detail,
    }
  },
}))
