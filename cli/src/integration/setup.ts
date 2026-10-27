import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'

import { applyEdits, modify, parse } from 'jsonc-parser'
import { parse as parseToml } from 'smol-toml'

import {
  checkoutMcpLaunch,
  resolveMcpLaunch,
  type McpLaunch,
} from '../canonical.js'
import type { HostEnvironment } from '../env.js'
import { fileExists, findBinary } from '../harnesses/shared.js'
import { entryLaunchProblem } from '../registration.js'
import {
  hooksPresent,
  mergeHooks,
  opencodePluginSource,
  type CliInvocation,
} from './hook-config.js'
import type { HookHarness } from './hook-normalize.js'

export const MCP_SERVER_NAME = '876-projects'
const TOML_START = '# >>> eight76 mcp >>>'
const TOML_END = '# <<< eight76 mcp <<<'

export type SetupHarnessId = HookHarness | 'cline' | 'kilo'

export interface SetupTarget {
  id: SetupHarnessId
  name: string
  hooks: boolean
  /** Where the MCP entry lives. */
  mcpFile(home: string): string
  hooksFile?(home: string): string
  detect(env: HostEnvironment): Promise<string | null>
}

const vscodeStorage = (home: string, ext: string, file: string) =>
  join(home, '.config', 'Code', 'User', 'globalStorage', ext, 'settings', file)

async function firstExisting(paths: string[]): Promise<string | null> {
  for (const p of paths) if (await fileExists(p)) return p
  return null
}

export const SETUP_TARGETS: SetupTarget[] = [
  {
    id: 'claude-code',
    name: 'Claude Code',
    hooks: true,
    mcpFile: (h) => join(h, '.claude.json'),
    hooksFile: (h) => join(h, '.claude', 'settings.json'),
    async detect(env) {
      return (
        (await firstExisting([join(env.homeDir, '.claude')])) ??
        (await findBinary(env, ['claude']))
      )
    },
  },
  {
    id: 'codex',
    name: 'Codex',
    hooks: true,
    mcpFile: (h) => join(h, '.codex', 'config.toml'),
    hooksFile: (h) => join(h, '.codex', 'hooks.json'),
    detect: (env) => firstExisting([join(env.homeDir, '.codex')]),
  },
  {
    id: 'opencode',
    name: 'OpenCode',
    hooks: true,
    mcpFile: (h) => join(h, '.config', 'opencode', 'opencode.json'),
    hooksFile: (h) => join(h, '.config', 'opencode', 'plugins', 'eight76.js'),
    async detect(env) {
      return (
        (await firstExisting([join(env.homeDir, '.config', 'opencode')])) ??
        (await findBinary(env, ['opencode']))
      )
    },
  },
  {
    id: 'cursor',
    name: 'Cursor',
    hooks: true,
    mcpFile: (h) => join(h, '.cursor', 'mcp.json'),
    hooksFile: (h) => join(h, '.cursor', 'hooks.json'),
    detect: (env) => firstExisting([join(env.homeDir, '.cursor')]),
  },
  {
    id: 'agy',
    name: 'Antigravity',
    hooks: true,
    // antigravity.google/docs/{mcp,hooks}.md, verified 2026-10-27.
    mcpFile: (h) => join(h, '.gemini', 'config', 'mcp_config.json'),
    hooksFile: (h) => join(h, '.gemini', 'config', 'hooks.json'),
    async detect(env) {
      return (
        (await findBinary(env, ['agy'])) ??
        (await firstExisting([
          join(env.homeDir, '.gemini', 'config', 'mcp_config.json'),
        ]))
      )
    },
  },
  {
    id: 'cline',
    name: 'Cline',
    hooks: false,
    mcpFile: (h) =>
      vscodeStorage(h, 'saoudrizwan.claude-dev', 'cline_mcp_settings.json'),
    detect: (env) =>
      firstExisting([
        join(
          env.homeDir,
          '.config',
          'Code',
          'User',
          'globalStorage',
          'saoudrizwan.claude-dev'
        ),
      ]),
  },
  {
    id: 'kilo',
    name: 'Kilo Code',
    hooks: false,
    mcpFile: (h) => vscodeStorage(h, 'kilocode.kilo-code', 'mcp_settings.json'),
    detect: (env) =>
      firstExisting([
        join(
          env.homeDir,
          '.config',
          'Code',
          'User',
          'globalStorage',
          'kilocode.kilo-code'
        ),
      ]),
  },
]

export async function detectTargets(
  env: HostEnvironment
): Promise<{ target: SetupTarget; evidence: string }[]> {
  const found: { target: SetupTarget; evidence: string }[] = []
  for (const target of SETUP_TARGETS) {
    const evidence = await target.detect(env)
    if (evidence) found.push({ target, evidence })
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
  if (id === 'opencode')
    return {
      type: 'local',
      command: [launch.command, ...launch.args],
      enabled: true,
    }
  if (id === 'claude-code')
    return { type: 'stdio', command: launch.command, args: launch.args }
  return { command: launch.command, args: launch.args }
}

function mcpKey(id: SetupHarnessId): string {
  return id === 'opencode' ? 'mcp' : 'mcpServers'
}

function tomlBlock(launch: McpLaunch): string {
  const q = (s: string) => JSON.stringify(s)
  return `${TOML_START}\n[mcp_servers.${q(MCP_SERVER_NAME)}]\ncommand = ${q(launch.command)}\nargs = [${launch.args.map(q).join(', ')}]\n${TOML_END}\n`
}

export function applyMcpEntry(
  id: SetupHarnessId,
  before: string | null,
  launch: McpLaunch
): string {
  if (id === 'codex') {
    const text = before ?? ''
    const block = tomlBlock(launch)
    const managed = new RegExp(`${TOML_START}[\\s\\S]*?${TOML_END}\\n?`)
    if (managed.test(text)) return text.replace(managed, block)
    if (/^\s*\[mcp_servers\.(?:"876-projects"|876-projects)\]/m.test(text))
      return text // hand-written entry: leave it alone
    return `${text}${text && !text.endsWith('\n') ? '\n' : ''}${text ? '\n' : ''}${block}`
  }
  const text = jsonBase(before)
  return setJson(text, [mcpKey(id), MCP_SERVER_NAME], mcpEntryFor(id, launch))
}

/** Why a present entry cannot launch from any directory, else `null`. */
export function mcpEntryProblem(
  id: SetupHarnessId,
  text: string | null
): string | null {
  if (text === null) return null
  let entry: unknown
  try {
    const parsed = (id === 'codex' ? parseToml(text) : parse(text)) as
      Record<string, Record<string, unknown> | undefined> | undefined
    entry =
      parsed?.[id === 'codex' ? 'mcp_servers' : mcpKey(id)]?.[MCP_SERVER_NAME]
  } catch {
    return null
  }
  return entry === undefined
    ? null
    : entryLaunchProblem(entry, id === 'opencode')
}

export function hasMcpEntry(id: SetupHarnessId, text: string | null): boolean {
  if (text === null) return false
  if (id === 'codex')
    return /^\s*\[mcp_servers\.(?:"876-projects"|876-projects)\]/m.test(text)
  const parsed = parse(text) as
    Record<string, Record<string, unknown>> | undefined
  return parsed?.[mcpKey(id)]?.[MCP_SERVER_NAME] !== undefined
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
  if (id === 'cursor' && parsed.version === undefined)
    next = setJson(next, ['version'], 1)
  return next
}

export function hasHooks(id: HookHarness, text: string | null): boolean {
  if (text === null) return false
  if (id === 'opencode') return text.includes('hook')
  const parsed = parse(text) as Record<string, unknown> | undefined
  return hooksPresent(id, id === 'agy' ? parsed?.eight76 : parsed?.hooks)
}

export interface SetupResult {
  id: SetupHarnessId
  name: string
  mcp: FileChange
  hooks: FileChange | 'n/a'
  files: string[]
}

export async function setupTarget(
  target: SetupTarget,
  env: HostEnvironment,
  options: { cli: CliInvocation; launch: McpLaunch }
): Promise<SetupResult> {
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
    }
  }
  return { id: target.id, name: target.name, mcp: mcpChange, hooks, files }
}
