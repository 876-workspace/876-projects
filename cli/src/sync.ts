import { copyFile, mkdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'

import {
  CANONICAL_PROJECTS_MCP,
  PROJECTS_MCP_SERVER_NAME,
} from './canonical.js'
import type { HostEnvironment } from './env.js'
import type { HarnessId } from './harness.js'
import {
  agyConfigPaths,
  claudeConfigPaths,
  clineConfigPaths,
  codexConfigPaths,
  geminiConfigPaths,
  HARNESS_ADAPTERS,
  opencodeConfigPaths,
} from './harnesses/adapters.js'
import { discoverHarnesses } from './harnesses/index.js'
import { fileExists, readTextFile } from './harnesses/shared.js'
import {
  canonicalEntry,
  entryLaunchProblem,
  entryState,
  registrationStatus,
} from './registration.js'

export interface SyncOptions {
  dryRun?: boolean
  /** Rewrite registrations whose endpoint does not match canonical. */
  force?: boolean
  /** Only rewrite registrations that cannot launch; add none. */
  repairOnly?: boolean
}

export type SyncAction =
  | 'configured'
  | 'already-configured'
  | 'skipped-not-installed'
  | 'misconfigured'
  | 'failed'
  | 'dry-run'

export interface HarnessSyncResult {
  id: HarnessId
  displayName: string
  action: SyncAction
  detail?: string
}

export function registryPath(env: HostEnvironment): string {
  return join(env.homeDir, '.config', '876', 'mcp.json')
}

async function backupFile(path: string): Promise<void> {
  await copyFile(path, `${path}.876-backup`)
}

async function writeJsonConfig(
  path: string,
  serversKey: string,
  options: SyncOptions
): Promise<{
  action: 'configured' | 'already-configured' | 'misconfigured' | 'failed'
  detail?: string
}> {
  const exists = await fileExists(path)
  let parsed: Record<string, unknown> = {}
  if (exists) {
    const text = await readTextFile(path)
    if (text === null)
      return { action: 'failed', detail: `${path}: unreadable` }
    try {
      const value: unknown = JSON.parse(text)
      if (value === null || typeof value !== 'object' || Array.isArray(value)) {
        return { action: 'failed', detail: `${path}: not a JSON object` }
      }
      parsed = value as Record<string, unknown>
    } catch {
      return {
        action: 'failed',
        detail: `${path}: unparseable; refusing to overwrite`,
      }
    }
  }
  const serversRaw = parsed[serversKey]
  const servers: Record<string, unknown> =
    serversRaw !== null &&
    typeof serversRaw === 'object' &&
    !Array.isArray(serversRaw)
      ? (serversRaw as Record<string, unknown>)
      : {}
  const current = servers[PROJECTS_MCP_SERVER_NAME]
  const opencode = serversKey === 'mcp'
  const state = current === undefined ? null : entryState(current, opencode)
  // A launch that works from any directory is respected, canonical or not;
  // one that cannot launch is repaired without --force.
  if (state === 'registered' && !options.force)
    return { action: 'already-configured' }
  if (state === 'missing' && !options.force)
    return {
      action: 'misconfigured',
      detail: `${path}: entry is disabled; run \`eight76 mcp sync --force\` to re-enable`,
    }
  if (state !== 'broken' && options.repairOnly)
    return { action: 'already-configured' }
  if (options.dryRun) return { action: 'configured', detail: 'dry-run' }
  const repaired =
    state === 'broken' ? entryLaunchProblem(current, opencode) : null
  servers[PROJECTS_MCP_SERVER_NAME] = canonicalEntry(opencode)
  parsed[serversKey] = servers
  await mkdir(dirname(path), { recursive: true })
  if (exists) await backupFile(path)
  await writeFile(path, `${JSON.stringify(parsed, null, 2)}\n`, 'utf8')
  return repaired
    ? { action: 'configured', detail: `repaired: ${repaired}` }
    : { action: 'configured' }
}

const CODEX_SECTION = `[mcp_servers."${PROJECTS_MCP_SERVER_NAME}"]`

function codexSection(text: string): { start: number; end: number } | null {
  const header =
    /^[ \t]*\[mcp_servers\.(?:"876-projects"|876-projects)\][ \t]*(?:#.*)?$/m.exec(
      text
    )
  if (!header) return null
  const start = header.index
  const bodyStart = start + header[0].length
  const nextHeader = /^[ \t]*\[/m.exec(text.slice(bodyStart))
  return { start, end: nextHeader ? bodyStart + nextHeader.index : text.length }
}

function codexSectionStatus(
  text: string
): 'match' | 'broken' | 'mismatch' | 'absent' {
  const bounds = codexSection(text)
  if (!bounds) return 'absent'
  const state = registrationStatus(text, 'codex')
  return state === 'registered'
    ? 'match'
    : state === 'broken'
      ? 'broken'
      : 'mismatch'
}

function codexDesiredSection(): string {
  const args = CANONICAL_PROJECTS_MCP.args.map((arg) => `"${arg}"`).join(', ')
  return `${CODEX_SECTION}\ncommand = "${CANONICAL_PROJECTS_MCP.command}"\nargs = [${args}]\n`
}

async function writeCodexConfig(
  path: string,
  options: SyncOptions
): Promise<{
  action: 'configured' | 'already-configured' | 'misconfigured' | 'failed'
  detail?: string
}> {
  const exists = await fileExists(path)
  const text = exists ? await readTextFile(path) : ''
  if (text === null) return { action: 'failed', detail: `${path}: unreadable` }
  if (registrationStatus(text, 'codex') === 'unreadable')
    return {
      action: 'failed',
      detail: `${path}: unparseable; refusing to overwrite`,
    }
  const status = codexSectionStatus(text)
  if (status === 'match' && !options.force)
    return { action: 'already-configured' }
  if (status === 'mismatch' && !options.force)
    return {
      action: 'misconfigured',
      detail: `${path}: entry is disabled or unparseable; run \`eight76 mcp sync --force\` to repair`,
    }
  if (status !== 'broken' && options.repairOnly)
    return { action: 'already-configured' }
  if (options.dryRun) return { action: 'configured', detail: 'dry-run' }
  let next: string
  if (status === 'absent') {
    const separator = text.length > 0 && !text.endsWith('\n') ? '\n' : ''
    const gap = text.length > 0 ? '\n' : ''
    next = `${text}${separator}${gap}${codexDesiredSection()}`
  } else {
    const { start, end } = codexSection(text)!
    next = `${text.slice(0, start)}${codexDesiredSection()}${text.slice(end)}`
  }
  await mkdir(dirname(path), { recursive: true })
  if (exists) await backupFile(path)
  await writeFile(path, next, 'utf8')
  return status === 'broken'
    ? { action: 'configured', detail: 'repaired: launch did not work' }
    : { action: 'configured' }
}

async function syncJsonHarness(
  id: HarnessId,
  displayName: string,
  targetPath: string,
  serversKey: string,
  options: SyncOptions
): Promise<HarnessSyncResult> {
  const outcome = await writeJsonConfig(targetPath, serversKey, options)
  if (outcome.action === 'configured' && outcome.detail === 'dry-run') {
    return { id, displayName, action: 'dry-run', detail: targetPath }
  }
  return { id, displayName, action: outcome.action, detail: outcome.detail }
}

/**
 * Reconciles one harness with the canonical Projects MCP registration.
 * Never touches harnesses that are not installed; never overwrites
 * unparseable configs; always backs up before the first write.
 */
export async function syncHarness(
  env: HostEnvironment,
  id: HarnessId,
  options: SyncOptions = {}
): Promise<HarnessSyncResult> {
  const adapter = HARNESS_ADAPTERS.find((entry) => entry.id === id)
  if (!adapter) {
    return {
      id,
      displayName: id,
      action: 'failed',
      detail: `unknown harness: ${id}`,
    }
  }
  const detection = await adapter.detect(env)
  if (!detection.installed) {
    return {
      id,
      displayName: adapter.displayName,
      action: 'skipped-not-installed',
    }
  }
  switch (id) {
    case 'claude':
      return syncJsonHarness(
        id,
        adapter.displayName,
        claudeConfigPaths(env)[0] ?? '',
        'mcpServers',
        options
      )
    case 'gemini':
      return syncJsonHarness(
        id,
        adapter.displayName,
        geminiConfigPaths(env)[0] ?? '',
        'mcpServers',
        options
      )
    case 'agy':
      return syncJsonHarness(
        id,
        adapter.displayName,
        agyConfigPaths(env)[0] ?? '',
        'mcpServers',
        options
      )
    case 'cline':
      return syncJsonHarness(
        id,
        adapter.displayName,
        clineConfigPaths(env)[0] ?? '',
        'mcpServers',
        options
      )
    case 'opencode': {
      // Only plain JSON is safe to merge; .jsonc comments would not survive.
      const [jsonPath, jsoncPath] = opencodeConfigPaths(env)
      const jsonExists = jsonPath ? await fileExists(jsonPath) : false
      const jsoncExists = jsoncPath ? await fileExists(jsoncPath) : false
      if (!jsonExists && jsoncExists) {
        return {
          id,
          displayName: adapter.displayName,
          action: 'failed',
          detail: `${jsoncPath}: jsonc is not merge-safe; migrate to opencode.json or register manually`,
        }
      }
      return syncJsonHarness(
        id,
        adapter.displayName,
        jsonPath ?? '',
        'mcp',
        options
      )
    }
    case 'codex': {
      const target = codexConfigPaths(env)[0] ?? ''
      const outcome = await writeCodexConfig(target, options)
      if (outcome.action === 'configured' && outcome.detail === 'dry-run') {
        return {
          id,
          displayName: adapter.displayName,
          action: 'dry-run',
          detail: target,
        }
      }
      return {
        id,
        displayName: adapter.displayName,
        action: outcome.action,
        detail: outcome.detail,
      }
    }
  }
}

async function syncRegistry(
  env: HostEnvironment,
  options: SyncOptions
): Promise<{ action: SyncAction; detail?: string }> {
  const path = registryPath(env)
  const desired = {
    servers: {
      projects: {
        name: PROJECTS_MCP_SERVER_NAME,
        transport: CANONICAL_PROJECTS_MCP.transport,
        command: CANONICAL_PROJECTS_MCP.command,
        args: CANONICAL_PROJECTS_MCP.args,
        requiredForTrackedDevelopment: true,
      },
    },
  }
  const exists = await fileExists(path)
  if (exists) {
    const text = await readTextFile(path)
    if (text !== null) {
      try {
        const parsed: unknown = JSON.parse(text)
        if (
          parsed !== null &&
          typeof parsed === 'object' &&
          JSON.stringify(
            (parsed as Record<string, unknown>).servers ?? null
          ) === JSON.stringify(desired.servers)
        ) {
          return { action: 'already-configured' }
        }
      } catch {
        return {
          action: 'failed',
          detail: `${path}: unparseable; refusing to overwrite`,
        }
      }
    }
  }
  if (options.dryRun) return { action: 'dry-run', detail: path }
  await mkdir(dirname(path), { recursive: true })
  if (exists) await backupFile(path)
  await writeFile(path, `${JSON.stringify(desired, null, 2)}\n`, 'utf8')
  return { action: 'configured' }
}

export interface SyncSummary {
  registry: { action: SyncAction; detail?: string }
  harnesses: HarnessSyncResult[]
}

export async function syncAllHarnesses(
  env: HostEnvironment,
  options: SyncOptions = {}
): Promise<SyncSummary> {
  const registry = await syncRegistry(env, options)
  const detections = await discoverHarnesses(env)
  const harnesses: HarnessSyncResult[] = []
  for (const detection of detections) {
    if (options.repairOnly && detection.projectsMcp !== 'broken') continue
    harnesses.push(await syncHarness(env, detection.id, options))
  }
  // Verify every write took effect; a write that does not verify is a failure.
  if (!options.dryRun) {
    const after = await discoverHarnesses(env)
    const afterById = new Map(
      after.map((detection) => [detection.id, detection])
    )
    for (const result of harnesses) {
      if (result.action !== 'configured') continue
      if (afterById.get(result.id)?.projectsMcp !== 'registered') {
        result.action = 'failed'
        result.detail = 'write did not verify; inspect the harness config'
      }
    }
  }
  return { registry, harnesses }
}
