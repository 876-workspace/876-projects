import {
  copyFile,
  mkdir,
  readdir,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises'
import { dirname, join } from 'node:path'

import { applyEdits, modify, parse } from 'jsonc-parser'
import { parse as parseToml } from 'smol-toml'
import { Document, parse as parseYaml, parseDocument } from 'yaml'
import { HARNESS_LAUNCH_PROFILES } from '@876/projects/ai-catalog/seed'

import {
  checkoutMcpLaunch,
  resolveMcpLaunch,
  type McpLaunch,
} from '../canonical.js'
import type { HostEnvironment } from '../env.js'
import { fileExists, findBinary } from '../harnesses/shared.js'
import { HARNESS_ADAPTERS } from '../harnesses/adapters.js'
import {
  expandConfigLocation,
  installConfigEnv,
  readAccountsConfig,
} from '../daemon/accounts.js'
import type { HarnessId } from '../harness.js'
import { entryLaunchProblem, mcpKeyPath, readPath } from '../registration.js'
import {
  hooksPresent,
  recordCheckMissing,
  claudePlanHooksPresent,
  staleHookMatchers,
  mergeHooks,
  opencodePluginSource,
  type CliInvocation,
} from './hook-config.js'
import type { HookHarness } from './hook-normalize.js'

export const MCP_SERVER_NAME = '876-projects'
const TOML_START = '# >>> eight76 mcp >>>'
const TOML_END = '# <<< eight76 mcp <<<'

export type SetupHarnessId = HarnessId | 'claude-code' | 'gemini'

export interface SetupTarget {
  id: SetupHarnessId
  name: string
  hooks: boolean
  /** Where the MCP entry lives. */
  mcpFile?(home: string): string
  hooksFile?(home: string): string
  detect(env: HostEnvironment): Promise<string | null>
}

function setupProfile(id: SetupHarnessId) {
  if (id === 'gemini')
    return {
      ...HARNESS_LAUNCH_PROFILES.agy,
      mcp: {
        ...HARNESS_LAUNCH_PROFILES.agy.mcp!,
        paths: ['.gemini/settings.json'],
      },
    }
  return HARNESS_LAUNCH_PROFILES[id === 'claude-code' ? 'claude' : id]
}

export const SETUP_TARGETS: SetupTarget[] = HARNESS_ADAPTERS.map((adapter) => {
  const profile = HARNESS_LAUNCH_PROFILES[adapter.id]
  const hooks = profile.hooks
  return {
    id: hooks?.adapter ?? adapter.id,
    name: adapter.displayName,
    hooks: hooks !== null,
    mcpFile: profile.mcp
      ? (home: string) => join(home, profile.mcp!.paths[0]!)
      : undefined,
    hooksFile: hooks ? (home: string) => join(home, hooks.path) : undefined,
    async detect(env: HostEnvironment) {
      const detection = await adapter.detect(env)
      if (detection.installed) return detection.evidence[0]!
      // Empty configuration directories remain an installation signal for setup.
      if (profile.mcp) {
        const directory = dirname(
          join(env.homeDir, profile.hooks?.path ?? profile.mcp.paths[0]!)
        )
        if (directory !== env.homeDir && (await fileExists(directory)))
          return directory
      }
      return null
    },
  }
})
SETUP_TARGETS.push({
  id: 'gemini',
  name: 'Gemini CLI',
  hooks: true,
  mcpFile: (home) => join(home, '.gemini/settings.json'),
  hooksFile: (home) => join(home, '.gemini/settings.json'),
  async detect(env) {
    return (
      (await findBinary(env, ['gemini'])) ??
      ((await fileExists(join(env.homeDir, '.gemini/settings.json')))
        ? join(env.homeDir, '.gemini/settings.json')
        : null)
    )
  },
})
export async function detectTargets(
  env: HostEnvironment,
  processEnv: NodeJS.ProcessEnv = process.env
): Promise<{ target: SetupTarget; evidence: string }[]> {
  const found: { target: SetupTarget; evidence: string }[] = []
  for (const target of SETUP_TARGETS) {
    const evidence = await target.detect(env)
    if (target.id !== 'claude-code') {
      if (evidence) found.push({ target, evidence })
      continue
    }
    const accounts = await readAccountsConfig(env.homeDir)
    const folders = new Map<string, string>()
    const active = processEnv.CLAUDE_CONFIG_DIR?.trim()
    if (evidence || active)
      folders.set(
        active
          ? expandConfigLocation(active, env.homeDir)
          : join(env.homeDir, '.claude'),
        target.name
      )
    for (const [id, instance] of Object.entries(accounts.instances)) {
      if (instance.harness !== 'claude' && instance.harness !== 'claude-code')
        continue
      const dir = installConfigEnv(
        'claude',
        instance,
        env.homeDir
      ).CLAUDE_CONFIG_DIR
      const home = instance.env?.HOME
        ? expandConfigLocation(instance.env.HOME, env.homeDir)
        : env.homeDir
      folders.set(
        dir ? expandConfigLocation(dir, home) : join(home, '.claude'),
        id
      )
    }
    for (const [dir, name] of folders) {
      found.push({
        target: {
          ...target,
          name,
          hooksFile: () => join(dir, 'settings.json'),
        },
        evidence: dir,
      })
    }
  }
  return found
}

export type { McpLaunch }

export function mcpLaunch(local: { repoRoot: string } | null): McpLaunch {
  if (local && !process.env.EIGHT76_MCP_COMMAND?.trim())
    return checkoutMcpLaunch(local.repoRoot)
  return resolveMcpLaunch()
}

/** How hooks invoke the CLI: local dist, an installed binary, else npx. */
export async function resolveCli(
  env: HostEnvironment,
  local: { repoRoot: string } | null
): Promise<CliInvocation> {
  if (local) return ['node', join(local.repoRoot, 'cli', 'dist', 'cli.js')]
  if (await findBinary(env, ['eight76'])) return ['eight76']
  // npx adds start-up latency to every hook; `npm i -g eight76` avoids it.
  return ['npx', '-y', 'eight76']
}

export type FileChange = 'created' | 'updated' | 'unchanged'

async function readOptional(path: string): Promise<string | null> {
  try {
    return await readFile(path, 'utf8')
  } catch {
    return null
  }
}

/** Write only on change; keep the first pre-existing version as `.876-backup`. */
async function writeIfChanged(
  path: string,
  before: string | null,
  after: string
): Promise<FileChange> {
  if (before === after) return 'unchanged'
  await mkdir(dirname(path), { recursive: true })
  if (before !== null && !(await fileExists(`${path}.876-backup`)))
    await copyFile(path, `${path}.876-backup`)
  await writeFile(path, after, 'utf8')
  return before === null ? 'created' : 'updated'
}

const FORMAT = { formattingOptions: { insertSpaces: true, tabSize: 2 } }

function setJson(text: string, path: (string | number)[], value: unknown) {
  return applyEdits(text, modify(text, path, value, FORMAT))
}

function jsonBase(text: string | null): string {
  return text && text.trim() ? text : '{}'
}

export function mcpEntryFor(id: SetupHarnessId, launch: McpLaunch): unknown {
  if (setupProfile(id).mcp?.entry === 'opencode')
    return {
      type: 'local',
      command: [launch.command, ...launch.args],
    }
  if (id === 'claude-code')
    return { type: 'stdio', command: launch.command, args: launch.args }
  return { command: launch.command, args: launch.args }
}

function mcpKeyFor(id: SetupHarnessId): string[] {
  const mcp = setupProfile(id).mcp
  if (!mcp) throw new Error(`No verified MCP file encoder for ${id}`)
  return mcpKeyPath(mcp)
}

function serverName(id: SetupHarnessId): string {
  return setupProfile(id).mcp?.serverName ?? MCP_SERVER_NAME
}

function tomlEntryPattern(id: SetupHarnessId): RegExp {
  const name = serverName(id).replace(/[-]/g, '\\-')
  return new RegExp(`^\\s*\\[mcp_servers\\.(?:"${name}"|${name})\\]`, 'm')
}

function tomlBlock(id: SetupHarnessId, launch: McpLaunch): string {
  const q = (s: string) => JSON.stringify(s)
  return `${TOML_START}\n[mcp_servers.${q(serverName(id))}]\ncommand = ${q(launch.command)}\nargs = [${launch.args.map(q).join(', ')}]\n${TOML_END}\n`
}

export function applyMcpEntry(
  id: SetupHarnessId,
  before: string | null,
  launch: McpLaunch
): string {
  if (setupProfile(id).mcp?.format === 'yaml') {
    const doc = before?.trim() ? parseDocument(before) : new Document({})
    if (doc.errors.length > 0)
      throw new Error(`${id}: config is not valid YAML; refusing to overwrite`)
    doc.setIn([...mcpKeyFor(id), serverName(id)], mcpEntryFor(id, launch))
    return String(doc)
  }
  if (setupProfile(id).mcp?.format === 'toml') {
    const text = before ?? ''
    const block = tomlBlock(id, launch)
    const managed = new RegExp(`${TOML_START}[\\s\\S]*?${TOML_END}\\n?`)
    if (managed.test(text)) return text.replace(managed, block)
    if (tomlEntryPattern(id).test(text)) return text // hand-written entry: leave it alone
    return `${text}${text && !text.endsWith('\n') ? '\n' : ''}${text ? '\n' : ''}${block}`
  }
  let text = jsonBase(before)
  const profile = setupProfile(id).mcp!
  const parsed = parse(text) as Record<string, unknown>
  if (profile.forbiddenKeys?.some((key) => key in parsed))
    throw new Error(`${id}: incompatible legacy MCP key; migrate before setup`)
  for (const [key, value] of Object.entries(profile.rootDefaults ?? {}))
    if (!(key in parsed)) text = setJson(text, [key], value)
  const path = mcpKeyFor(id)
  // opencode v2: drop a flat v1 `mcp.<name>` entry so the server is declared once.
  if (path.length === 2 && readPath(parsed, [path[0]!, serverName(id)]))
    text = setJson(text, [path[0]!, serverName(id)], undefined)
  return setJson(text, [...path, serverName(id)], mcpEntryFor(id, launch))
}

/** Why a present entry cannot launch from any directory, else `null`. */
export function mcpEntryProblem(
  id: SetupHarnessId,
  text: string | null
): string | null {
  if (text === null) return null
  let entry: unknown
  try {
    const format = setupProfile(id).mcp?.format
    const parsed =
      format === 'toml'
        ? parseToml(text)
        : format === 'yaml'
          ? parseYaml(text)
          : parse(text)
    entry = (readPath(parsed, mcpKeyFor(id)) as Record<string, unknown>)?.[
      serverName(id)
    ]
  } catch {
    return null
  }
  return entry === undefined
    ? null
    : entryLaunchProblem(entry, setupProfile(id).mcp?.entry === 'opencode')
}

export function hasMcpEntry(id: SetupHarnessId, text: string | null): boolean {
  if (text === null) return false
  if (setupProfile(id).mcp?.format === 'toml')
    return tomlEntryPattern(id).test(text)
  const parsed =
    setupProfile(id).mcp?.format === 'yaml' ? parseYaml(text) : parse(text)
  const servers = readPath(parsed, mcpKeyFor(id)) as
    Record<string, unknown> | undefined
  return servers?.[serverName(id)] !== undefined
}

/** OpenCode 1 reads `plugins/`; OpenCode 2 reads `plugin/` and `plugins/`. */
export const OPENCODE_PLUGIN_DIRS = [
  '.config/opencode/plugin',
  '.config/opencode/plugins',
] as const

/** True for a plugin file that `eight76 setup` wrote, in this or an older form. */
export function isManagedOpenCodePlugin(text: string): boolean {
  return (
    text.trimStart().startsWith('// Managed by `eight76 setup`') ||
    /\bnpx\s+-y\s+eight76\b/.test(text)
  )
}

/** Every managed OpenCode plugin file in both folders. */
export async function managedOpenCodePlugins(home: string): Promise<string[]> {
  const found: string[] = []
  for (const dir of OPENCODE_PLUGIN_DIRS) {
    const names = await readdir(join(home, dir)).catch(() => [] as string[])
    for (const name of names) {
      if (!/\.(?:m?js|ts)$/.test(name)) continue
      const path = join(home, dir, name)
      const text = await readOptional(path)
      if (text !== null && isManagedOpenCodePlugin(text)) found.push(path)
    }
  }
  return found
}

export function applyHooks(
  id: HookHarness,
  before: string | null,
  cli: CliInvocation
): string {
  if (id === 'opencode') return opencodePluginSource(cli)
  const text = jsonBase(before)
  const parsed = (parse(text) ?? {}) as Record<string, unknown>
  if (id === 'agy')
    return setJson(text, ['eight76'], mergeHooks(id, undefined, cli))
  let next = setJson(text, ['hooks'], mergeHooks(id, parsed.hooks, cli))
  if (id === 'claude-code')
    next = setJson(next, ['env', 'CLAUDE_CODE_ENABLE_TODO_TOOLS'], '1')
  if (id === 'cursor' && parsed.version === undefined)
    next = setJson(next, ['version'], 1)
  return next
}

export function claudeTodosEnabled(text: string | null): boolean {
  return (
    text !== null && parse(text)?.env?.CLAUDE_CODE_ENABLE_TODO_TOOLS === '1'
  )
}

export function hasHooks(id: HookHarness, text: string | null): boolean {
  if (text === null) return false
  if (id === 'opencode') return text.includes('hook')
  const parsed = parse(text) as Record<string, unknown> | undefined
  if (id === 'claude-code') return claudePlanHooksPresent(parsed?.hooks)
  return hooksPresent(id, id === 'agy' ? parsed?.eight76 : parsed?.hooks)
}

/** Matchers in our hook entries that name a retired MCP tool (empty when none). */
export function staleHooks(id: HookHarness, text: string | null): string[] {
  if (text === null || id === 'opencode') return []
  const parsed = parse(text) as Record<string, unknown> | undefined
  return staleHookMatchers(id, id === 'agy' ? parsed?.eight76 : parsed?.hooks)
}

/** True when setup would install the record check and this file lacks it. */
export function lacksRecordCheck(id: HookHarness, text: string | null): boolean {
  if (text === null) return false
  const parsed =
    id === 'opencode'
      ? undefined
      : (parse(text) as Record<string, unknown> | undefined)
  return recordCheckMissing(id, id === 'agy' ? parsed?.eight76 : parsed?.hooks)
}

export interface SetupResult {
  id: SetupHarnessId
  name: string
  mcp: FileChange | 'n/a'
  hooks: FileChange | 'n/a'
  files: string[]
}

export async function setupTarget(
  target: SetupTarget,
  env: HostEnvironment,
  options: { cli: CliInvocation; launch: McpLaunch }
): Promise<SetupResult> {
  if (!target.mcpFile)
    return {
      id: target.id,
      name: target.name,
      mcp: 'n/a',
      hooks: 'n/a',
      files: [],
    }
  const mcpPath = target.mcpFile(env.homeDir)
  const files = [mcpPath]
  // Apply both changes together when a target shares its config file.
  const sameFile = target.hooksFile?.(env.homeDir) === mcpPath
  let mcpText = await readOptional(mcpPath)
  const mcpBefore = mcpText
  mcpText = applyMcpEntry(target.id, mcpText, options.launch)
  let hooks: SetupResult['hooks'] = 'n/a'
  if (target.hooks && sameFile) {
    mcpText = applyHooks(target.id as HookHarness, mcpText, options.cli)
  }
  const mcpChange = await writeIfChanged(mcpPath, mcpBefore, mcpText)
  if (target.hooks && target.hooksFile) {
    if (sameFile) {
      hooks = mcpChange
    } else {
      const hooksPath = target.hooksFile(env.homeDir)
      files.push(hooksPath)
      const before = await readOptional(hooksPath)
      hooks = await writeIfChanged(
        hooksPath,
        before,
        applyHooks(target.id as HookHarness, before, options.cli)
      )
      // One managed plugin: older copies in either folder would send every
      // event twice. Files setup did not write are never touched.
      if (target.id === 'opencode')
        for (const path of await managedOpenCodePlugins(env.homeDir))
          if (path !== hooksPath) {
            await rm(path, { force: true })
            files.push(path)
          }
    }
  }
  return { id: target.id, name: target.name, mcp: mcpChange, hooks, files }
}
