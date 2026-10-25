import { readFile, stat } from 'node:fs/promises'

import type { HostEnvironment } from '../env.js'
import {
  credentialsPath,
  readCredentials,
  validatePlatformKey,
} from './credentials.js'
import type { HookHarness } from './hook-normalize.js'
import { detectTargets, hasHooks, hasMcpEntry } from './setup.js'

export interface DoctorCheck {
  name: string
  ok: boolean
  detail: string
}

async function readOptional(path: string): Promise<string | null> {
  try {
    return await readFile(path, 'utf8')
  } catch {
    return null
  }
}

export async function runDoctor(
  env: HostEnvironment,
  fetchImpl: typeof fetch = globalThis.fetch.bind(globalThis)
): Promise<DoctorCheck[]> {
  const checks: DoctorCheck[] = []
  const creds = await readCredentials(env.homeDir)
  const path = credentialsPath(env.homeDir)
  if (!creds) {
    checks.push({ name: 'credentials', ok: false, detail: `missing or incomplete (${path}); run eight76 login` })
  } else {
    let mode = ''
    try {
      mode = ((await stat(path)).mode & 0o777).toString(8)
    } catch {}
    checks.push({
      name: 'credentials',
      ok: mode === '600' || env.platform === 'win32',
      detail: mode === '600' ? path : `${path} has mode ${mode}, expected 600`,
    })
    const key = await validatePlatformKey(creds, fetchImpl)
    checks.push({
      name: 'platform key',
      ok: key.ok,
      detail: key.ok ? 'service-token exchange succeeded' : key.error,
    })
    try {
      const response = await fetchImpl(creds.projectsApiUrl, {
        method: 'GET',
        signal: AbortSignal.timeout(5000),
      })
      checks.push({
        name: 'projects api',
        ok: response.status < 500,
        detail: `${creds.projectsApiUrl} responded ${response.status}`,
      })
    } catch (error) {
      checks.push({
        name: 'projects api',
        ok: false,
        detail: `${creds.projectsApiUrl} unreachable: ${error instanceof Error ? error.message : 'error'}`,
      })
    }
  }
  const detected = await detectTargets(env)
  if (detected.length === 0)
    checks.push({ name: 'harnesses', ok: false, detail: 'none detected' })
  for (const { target } of detected) {
    const mcp = await readOptional(target.mcpFile(env.homeDir))
    checks.push({
      name: `${target.id} mcp`,
      ok: hasMcpEntry(target.id, mcp),
      detail: hasMcpEntry(target.id, mcp) ? 'entry present' : 'entry missing; run eight76 setup',
    })
    if (target.hooks && target.hooksFile) {
      const hooks = await readOptional(target.hooksFile(env.homeDir))
      const ok = hasHooks(target.id as HookHarness, hooks)
      checks.push({
        name: `${target.id} hooks`,
        ok,
        detail: ok ? 'present' : 'missing; run eight76 setup',
      })
    }
  }
  return checks
}

export const renderCheck = (c: DoctorCheck) =>
  `${c.ok ? 'ok  ' : 'FAIL'} ${c.name}: ${c.detail}`
