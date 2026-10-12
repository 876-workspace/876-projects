import { copyFile, mkdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'

import {
  CANONICAL_PROJECTS_MCP,
  PROJECTS_MCP_SERVER_NAME,
} from './canonical.js'
import type { HostEnvironment } from './env.js'
import type { HarnessId } from './harness.js'
import {
  claudeConfigPaths,
  clineConfigPaths,
  codexConfigPaths,
  geminiConfigPaths,
  HARNESS_ADAPTERS,
  opencodeConfigPaths,
} from './harnesses/adapters.js'
import { discoverHarnesses } from './harnesses/index.js'
import { fileExists, readTextFile } from './harnesses/shared.js'

export interface SyncOptions {
  dryRun?: boolean
  /** Rewrite registrations whose endpoint does not match canonical. */
  force?: boolean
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

function canonicalEntry(): { command: string; args: string[] } {
  return {
    command: CANONICAL_PROJECTS_MCP.command,
    args: [...CANONICAL_PROJECTS_MCP.args],
  }
}

function entryMatchesCanonical(entry: unknown): boolean {
  if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) {
    return false
  }
  const record = entry as Record<string, unknown>
  return (
    record.command === CANONICAL_PROJECTS_MCP.command &&
    JSON.stringify(record.args ?? null) ===
      JSON.stringify(CANONICAL_PROJECTS_MCP.args)
  )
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
  if (current !== undefined) {
    if (entryMatchesCanonical(current)) return { action: 'already-configured' }
    if (!options.force)
      return {
        action: 'misconfigured',
        detail: `${path}: entry differs from canonical; rerun with --force`,
      }
  }
  if (options.dryRun) return { action: 'configured', detail: 'dry-run' }
  servers[PROJECTS_MCP_SERVER_NAME] = canonicalEntry()
  parsed[serversKey] = servers
  await mkdir(dirname(path), { recursive: true })
  if (exists) await backupFile(path)
  await writeFile(path, `${JSON.stringify(parsed, null, 2)}\n`, 'utf8')
  return { action: 'configured' }
}

const CODEX_SECTION = `[mcp_servers."${PROJECTS_MCP_SERVER_NAME}"]`

function codexSectionStatus(text: string): 'match' | 'mismatch' | 'absent' {
  const start = text.indexOf(CODEX_SECTION)
  if (start < 0) {
    // Also accept the bare-table form some versions emit.
    const bare = `[mcp_servers.${PROJECTS_MCP_SERVER_NAME}]`
    if (!text.includes(bare)) return 'absent'
  }
  const sectionStart = start >= 0 ? start : text.indexOf('[mcp_servers.')
  const rest = text.slice(sectionStart)
  const nextHeader = rest.indexOf('\n[', 1)
  const section = nextHeader >= 0 ? rest.slice(0, nextHeader) : rest
  const matches =
    section.includes(`command = "${CANONICAL_PROJECTS_MCP.command}"`) &&
    section.includes('@876/projects-mcp')
  return matches ? 'match' : 'mismatch'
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
  const status = codexSectionStatus(text)
  if (status === 'match') return { action: 'already-configured' }
  if (status === 'mismatch' && !options.force)
    return {
      action: 'misconfigured',
      detail: `${path}: entry differs from canonical; rerun with --force`,
    }
  if (options.dryRun) return { action: 'configured', detail: 'dry-run' }
  let next: string
  if (status === 'absent') {
    const separator = text.length > 0 && !text.endsWith('\n') ? '\n' : ''
    const gap = text.length > 0 ? '\n' : ''
    next = `${text}${separator}${gap}${codexDesiredSection()}`
  } else {
    const start = text.indexOf('[mcp_servers.')
    const rest = text.slice(start)
    const nextHeader = rest.indexOf('\n[', 1)
    const end = nextHeader >= 0 ? start + nextHeader + 1 : text.length
    next = `${text.slice(0, start)}${codexDesiredSection()}${text.slice(end)}`
  }
  await mkdir(dirname(path), { recursive: true })
  if (exists) await backupFile(path)
  await writeFile(path, next, 'utf8')
  return { action: 'configured' }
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
