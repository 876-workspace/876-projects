import { copyFile, mkdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { Document, parseDocument } from 'yaml'
import { HARNESS_LAUNCH_PROFILES } from '@876/projects/ai-catalog/seed'

import {
  CANONICAL_PROJECTS_MCP,
  PROJECTS_MCP_SERVER_NAME,
} from './canonical.js'
import type { HostEnvironment } from './env.js'
import type { HarnessId } from './harness.js'
import { HARNESS_ADAPTERS } from './harnesses/adapters.js'
import { discoverHarnesses } from './harnesses/index.js'
import { fileExists, readTextFile } from './harnesses/shared.js'
import {
  canonicalEntry,
  entryLaunchProblem,
  entryState,
  mcpKeyPath,
  readPath,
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

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

async function backupFile(path: string): Promise<void> {
  await copyFile(path, `${path}.876-backup`)
}

async function writeJsonConfig(
  path: string,
  options: SyncOptions,
  profile: NonNullable<(typeof HARNESS_LAUNCH_PROFILES)[HarnessId]['mcp']>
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
  if (profile.forbiddenKeys?.some((key) => key in parsed))
    return {
      action: 'failed',
      detail: `${path}: incompatible legacy MCP key; migrate before setup`,
    }
  const keyPath = mcpKeyPath(profile)
  const serversRaw = readPath(parsed, keyPath)
  const servers: Record<string, unknown> =
    serversRaw !== null &&
    typeof serversRaw === 'object' &&
    !Array.isArray(serversRaw)
      ? (serversRaw as Record<string, unknown>)
      : {}
  const serverName = profile.serverName ?? PROJECTS_MCP_SERVER_NAME
  const current = servers[serverName]
  const opencode = profile.entry === 'opencode'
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
  servers[serverName] = canonicalEntry(opencode)
  if (keyPath.length === 2) {
    // opencode v2 keeps servers under `mcp.servers`; a flat v1 entry beside
    // it (`mcp.<name>`) is dropped so the server is declared once.
    const parent = record(parsed[keyPath[0]!]) ?? {}
    delete parent[serverName]
    parent[keyPath[1]!] = servers
    parsed[keyPath[0]!] = parent
  } else parsed[keyPath[0]!] = servers
  for (const [key, value] of Object.entries(profile.rootDefaults ?? {}))
    if (!(key in parsed)) parsed[key] = value
  await mkdir(dirname(path), { recursive: true })
  if (exists) await backupFile(path)
  await writeFile(path, `${JSON.stringify(parsed, null, 2)}\n`, 'utf8')
  return repaired
    ? { action: 'configured', detail: `repaired: ${repaired}` }
    : { action: 'configured' }
}

function tomlServerName(id: HarnessId): string {
  return HARNESS_LAUNCH_PROFILES[id].mcp?.serverName ?? PROJECTS_MCP_SERVER_NAME
}

export function tomlSection(
  text: string,
  id: HarnessId
): { start: number; end: number } | null {
  const name = tomlServerName(id).replace(/-/g, '\\-')
  const header = new RegExp(
    `^[ \\t]*\\[mcp_servers\\.(?:"${name}"|${name})\\][ \\t]*(?:#.*)?$`,
    'm'
  ).exec(text)
  if (!header) return null
  const start = header.index
  const bodyStart = start + header[0].length
  const nextHeader = /^[ \t]*\[/m.exec(text.slice(bodyStart))
  return { start, end: nextHeader ? bodyStart + nextHeader.index : text.length }
}

function tomlSectionStatus(
  text: string,
  id: HarnessId
): 'match' | 'broken' | 'mismatch' | 'absent' {
  const bounds = tomlSection(text, id)
  if (!bounds) return 'absent'
  const state = registrationStatus(text, id)
  return state === 'registered'
    ? 'match'
    : state === 'broken'
      ? 'broken'
      : 'mismatch'
}

function tomlDesiredSection(id: HarnessId): string {
  const args = CANONICAL_PROJECTS_MCP.args.map((arg) => `"${arg}"`).join(', ')
  return `[mcp_servers."${tomlServerName(id)}"]\ncommand = "${CANONICAL_PROJECTS_MCP.command}"\nargs = [${args}]\n`
}

async function writeTomlConfig(
  path: string,
  id: HarnessId,
  options: SyncOptions
): Promise<{
  action: 'configured' | 'already-configured' | 'misconfigured' | 'failed'
  detail?: string
}> {
  const exists = await fileExists(path)
  const text = exists ? await readTextFile(path) : ''
  if (text === null) return { action: 'failed', detail: `${path}: unreadable` }
  if (registrationStatus(text, id) === 'unreadable')
    return {
      action: 'failed',
      detail: `${path}: unparseable; refusing to overwrite`,
    }
  const status = tomlSectionStatus(text, id)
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
    next = `${text}${separator}${gap}${tomlDesiredSection(id)}`
  } else {
    const { start, end } = tomlSection(text, id)!
    next = `${text.slice(0, start)}${tomlDesiredSection(id)}${text.slice(end)}`
  }
  await mkdir(dirname(path), { recursive: true })
  if (exists) await backupFile(path)
  await writeFile(path, next, 'utf8')
  return status === 'broken'
    ? { action: 'configured', detail: 'repaired: launch did not work' }
    : { action: 'configured' }
}

async function writeYamlConfig(
  path: string,
  id: HarnessId,
  options: SyncOptions
): Promise<{
  action: 'configured' | 'already-configured' | 'misconfigured' | 'failed'
  detail?: string
}> {
  const exists = await fileExists(path)
  const text = exists ? await readTextFile(path) : ''
  if (text === null) return { action: 'failed', detail: `${path}: unreadable` }
  const doc = text.trim() ? parseDocument(text) : new Document({})
  if (doc.errors.length > 0 || (text.trim() && !record(doc.toJS())))
    return {
      action: 'failed',
      detail: `${path}: unparseable; refusing to overwrite`,
    }
  const profile = HARNESS_LAUNCH_PROFILES[id].mcp!
  const entryPath = [
    ...mcpKeyPath(profile),
    profile.serverName ?? PROJECTS_MCP_SERVER_NAME,
  ]
  const current: unknown = (
    doc.getIn(entryPath) as { toJSON?: () => unknown } | undefined
  )?.toJSON?.()
  const state = current === undefined ? null : entryState(current, false)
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
    state === 'broken' ? entryLaunchProblem(current, false) : null
  doc.setIn(entryPath, canonicalEntry(false))
  await mkdir(dirname(path), { recursive: true })
  if (exists) await backupFile(path)
  await writeFile(path, String(doc), 'utf8')
  return repaired
    ? { action: 'configured', detail: `repaired: ${repaired}` }
    : { action: 'configured' }
}

async function syncJsonHarness(
  id: HarnessId,
  displayName: string,
  targetPath: string,
  options: SyncOptions
): Promise<HarnessSyncResult> {
  const outcome = await writeJsonConfig(
    targetPath,
    options,
    HARNESS_LAUNCH_PROFILES[id].mcp!
  )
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
  const profile = HARNESS_LAUNCH_PROFILES[id].mcp
  if (!profile)
    return {
      id,
      displayName: adapter.displayName,
      action: 'failed',
      detail: 'No verified MCP file encoder for this harness',
    }
  const target =
    detection.configPaths.find((path) => detection.evidence.includes(path)) ??
    detection.configPaths[0]!
  if (profile.format === 'toml' || profile.format === 'yaml') {
    const outcome =
      profile.format === 'toml'
        ? await writeTomlConfig(target, id, options)
        : await writeYamlConfig(target, id, options)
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
  if (target.endsWith('.jsonc'))
    return {
      id,
      displayName: adapter.displayName,
      action: 'failed',
      detail: `${target}: jsonc is not merge-safe; migrate to JSON or register manually`,
    }
  return syncJsonHarness(id, adapter.displayName, target, options)
}

/**
 * Registers the canonical 876 MCP server in one harness config file, such as
 * a mapped install's own config directory, with the same merge-safe writers
 * as `eight76 mcp ensure`.
 */
export async function registerMcpAt(
  id: HarnessId,
  targetPath: string,
  options: SyncOptions = {}
): Promise<{
  action: 'configured' | 'already-configured' | 'misconfigured' | 'failed'
  detail?: string
}> {
  const profile = HARNESS_LAUNCH_PROFILES[id]?.mcp
  if (!profile)
    return { action: 'failed', detail: 'No verified MCP file encoder for this harness' }
  if (profile.format === 'toml') return writeTomlConfig(targetPath, id, options)
  if (profile.format === 'yaml') return writeYamlConfig(targetPath, id, options)
  if (targetPath.endsWith('.jsonc'))
    return {
      action: 'failed',
      detail: `${targetPath}: jsonc is not merge-safe; migrate to JSON or register manually`,
    }
  return writeJsonConfig(targetPath, options, profile)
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
