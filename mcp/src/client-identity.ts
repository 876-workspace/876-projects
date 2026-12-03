import { execFile } from 'node:child_process'
import { open, readdir, readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, join } from 'node:path'
import { promisify } from 'node:util'
import type { HarnessKey, ProcessIO } from '@876/projects/agent-lineage'
import type { SessionState } from '@876/projects/agent-session-state'
import type { ClientInfo } from './work-session.js'

const execute = promisify(execFile)

export const defaultProcessIO: ProcessIO = {
  readFile: (path) => readFile(path, 'utf8'),
  exec: async (file, args) =>
    (await execute(file, args, { timeout: 500, maxBuffer: 65536 })).stdout,
  platform: process.platform,
}

export type AncestorMatch = {
  pid: number
  harnessKey: HarnessKey
  harness: string
  model?: string
  reasoningEffort?: string
}

export type DiscoveredClientIdentity = {
  observedHarness?: string
  observedVersion?: string
  harness?: string
  harnessVersion?: string
  model?: string
  reasoningEffort?: string
  pid?: number
}

export type DiscoverClientIdentityOptions = {
  clientInfo?: ClientInfo
  binding?: SessionState | null
  nativeId?: string | null
  /**
   * The conversation started after this process did, so its binding is newer
   * than the process flags and environment.
   */
  preferBinding?: boolean
  env?: NodeJS.ProcessEnv
  homeDir?: string
  startPid?: number
  io?: ProcessIO
}

export function harnessKey(name: string): string {
  const key = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
  for (const [pattern, harness] of [
    ['claude', 'claude-code'],
    ['codex', 'codex'],
    ['opencode', 'opencode'],
    ['cursor', 'cursor'],
    ['cline', 'cline'],
    ['kilo', 'kilo-code'],
    ['agy', 'antigravity'],
    ['antigravity', 'antigravity'],
    ['windsurf', 'windsurf'],
    ['zed', 'zed'],
    ['vscode', 'vscode'],
    ['muse', 'muse'],
  ])
    if (key.includes(pattern!)) return harness!
  return key
}

/** Map a client-provided harness name, returning undefined when empty or unknown. */
export function normalizeObservedHarness(
  name: string | undefined
): string | undefined {
  const trimmed = name?.trim()
  if (!trimmed) return undefined
  const key = harnessKey(trimmed)
  return !key || key === 'unknown' ? undefined : key
}

function nonEmpty(value: string | undefined): string | undefined {
  const trimmed = value?.trim()
  return trimmed || undefined
}

function stripQuotes(value: string): string {
  const trimmed = value.trim()
  if (
    trimmed.length >= 2 &&
    ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'")))
  ) {
    return trimmed.slice(1, -1).trim()
  }
  return trimmed
}

function toPidHarnessKey(harness: string | undefined): HarnessKey | undefined {
  if (!harness) return undefined
  const mapped = harness === 'antigravity' ? 'agy' : harness
  if (
    mapped === 'claude-code' ||
    mapped === 'codex' ||
    mapped === 'cursor' ||
    mapped === 'opencode' ||
    mapped === 'agy' ||
    mapped === 'gemini'
  ) {
    return mapped
  }
  return undefined
}

function toApiHarness(key: HarnessKey): string {
  return key === 'agy' ? 'antigravity' : key
}

function matchHarnessProcess(comm: string, args: string[]): HarnessKey | null {
  const lower = comm.trim().toLowerCase()
  const arg0 = basename(args[0] ?? '').toLowerCase()
  const script = `${args[0] ?? ''} ${args[1] ?? ''}`.toLowerCase()
  if (
    /^claude(?:\.exe)?$/.test(lower) ||
    /^claude(?:\.exe)?$/.test(arg0) ||
    script.includes('@anthropic-ai/claude-code') ||
    script.includes('/claude-code/')
  ) {
    return 'claude-code'
  }
  if (
    /^codex(?:\.exe)?$/.test(lower) ||
    /^codex(?:\.exe)?$/.test(arg0) ||
    script.includes('@openai/codex')
  ) {
    return 'codex'
  }
  if (/^cursor(?:\.exe)?$/.test(lower) || /^cursor(?:\.exe)?$/.test(arg0))
    return 'cursor'
  if (/^opencode(?:\.exe)?$/.test(lower) || /^opencode(?:\.exe)?$/.test(arg0))
    return 'opencode'
  if (
    /^(?:agy|antigravity)(?:\.exe)?$/.test(lower) ||
    /^(?:agy|antigravity)(?:\.exe)?$/.test(arg0)
  ) {
    return 'agy'
  }
  if (
    /^gemini(?:\.exe)?$/.test(lower) ||
    /^gemini(?:\.exe)?$/.test(arg0) ||
    script.includes('gemini-cli')
  ) {
    return 'gemini'
  }
  return null
}

/** Extract `--model` / `-m`, `--effort`, and `-c` config overrides from process argv. */
export function parseCmdlineFlags(args: string[]): {
  model?: string
  reasoningEffort?: string
} {
  let model: string | undefined
  let reasoningEffort: string | undefined
  for (let i = 1; i < args.length; i += 1) {
    const token = args[i]
    if (!token) continue
    if (token === '--') break
    if (token === '--model' || token === '-m') {
      const next = args[i + 1]
      if (next && !next.startsWith('-')) {
        model = nonEmpty(stripQuotes(next))
        i += 1
      }
      continue
    }
    if (token.startsWith('--model=')) {
      model = nonEmpty(stripQuotes(token.slice('--model='.length)))
      continue
    }
    if (token === '--effort' || token === '--reasoning-effort') {
      const next = args[i + 1]
      if (next && !next.startsWith('-')) {
        reasoningEffort = nonEmpty(stripQuotes(next))
        i += 1
      }
      continue
    }
    if (token.startsWith('--effort=')) {
      reasoningEffort = nonEmpty(stripQuotes(token.slice('--effort='.length)))
      continue
    }
    if (token.startsWith('--reasoning-effort=')) {
      reasoningEffort = nonEmpty(
        stripQuotes(token.slice('--reasoning-effort='.length))
      )
      continue
    }
    let configPair: string | undefined
    if (token === '-c' || token === '--config') {
      const next = args[i + 1]
      if (next && !next.startsWith('-')) {
        configPair = next
        i += 1
      }
    } else if (token.startsWith('--config=')) {
      configPair = token.slice('--config='.length)
    }
    if (configPair) {
      const eq = configPair.indexOf('=')
      if (eq > 0) {
        const key = configPair.slice(0, eq).trim()
        const val = nonEmpty(stripQuotes(configPair.slice(eq + 1)))
        if (key === 'model') model = val
        else if (key === 'model_reasoning_effort') reasoningEffort = val
      }
    }
  }
  return {
    ...(model ? { model } : {}),
    ...(reasoningEffort ? { reasoningEffort } : {}),
  }
}

async function readProcessNode(
  pid: number,
  io: ProcessIO
): Promise<{ parent: number; name: string; args: string[] } | null> {
  if (!Number.isSafeInteger(pid) || pid <= 0) return null
  try {
    if (io.platform === 'linux') {
      const stat = await io.readFile(`/proc/${pid}/stat`)
      const open = stat.indexOf('(')
      const close = stat.lastIndexOf(')')
      if (open < 0 || close <= open) return null
      const name = stat.slice(open + 1, close)
      const fields = stat
        .slice(close + 2)
        .trim()
        .split(/\s+/)
      const parent = Number(fields[1])
      let args: string[] = []
      try {
        const raw = await io.readFile(`/proc/${pid}/cmdline`)
        args = raw.split('\0').filter((part, idx, arr) => {
          if (part.length > 0) return true
          return idx < arr.length - 1 && arr[idx + 1] !== ''
        })
      } catch {
        // Processes without readable cmdline still match on comm name.
      }
      return { parent, name, args }
    }
    if (io.platform === 'darwin') {
      const line = (
        await io.exec('ps', ['-p', String(pid), '-o', 'ppid=,comm='])
      ).trim()
      const match = /^(\d+)\s+(.+)$/.exec(line)
      if (!match) return null
      let args: string[] = []
      try {
        const cmdline = (
          await io.exec('ps', ['-p', String(pid), '-o', 'args='])
        ).trim()
        if (cmdline) args = cmdline.split(/\s+/)
      } catch {
        // Best-effort flag extraction.
      }
      return {
        parent: Number(match[1]),
        name: basename(match[2]!),
        args,
      }
    }
  } catch {
    return null
  }
  return null
}

/** Walk ancestors from `startPid` and return the nearest matching harness process. */
export async function findHarnessAncestor(
  startPid = process.pid,
  targetHarness?: string,
  io: ProcessIO = defaultProcessIO
): Promise<AncestorMatch | null> {
  const filterKey = toPidHarnessKey(targetHarness)
  let pid = startPid
  const seen = new Set<number>()
  for (let depth = 0; depth < 20 && pid > 1 && !seen.has(pid); depth += 1) {
    seen.add(pid)
    const node = await readProcessNode(pid, io)
    if (!node) return null
    const matched = matchHarnessProcess(node.name, node.args)
    if (matched && (!filterKey || matched === filterKey)) {
      return {
        pid,
        harnessKey: matched,
        harness: toApiHarness(matched),
        ...parseCmdlineFlags(node.args),
      }
    }
    pid = node.parent
  }
  return null
}

/** Determine harness directly from child-process environment variables. */
export function harnessFromEnv(
  env: NodeJS.ProcessEnv = process.env
): string | undefined {
  if (
    env.CLAUDE_CODE_SESSION_ID ||
    env.CLAUDE_SESSION_ID ||
    env.CLAUDECODE ||
    env.CLAUDE_CODE_ENTRYPOINT ||
    env.CLAUDE_CODE_EXECPATH ||
    env.CLAUDE_PID
  ) {
    return 'claude-code'
  }
  if (env.CODEX_THREAD_ID || env.CODEX_SESSION_ID) return 'codex'
  if (env.MUSE_SESSION_ID) return 'muse'
  if (env.OPENCODE_SESSION_ID || env.OPENCODE) return 'opencode'
  if (env.CURSOR_TRACE_ID) return 'cursor'
  if (env.GEMINI_SESSION_ID) return 'gemini'
  return undefined
}

function modelFromEnv(env: NodeJS.ProcessEnv): string | undefined {
  return (
    nonEmpty(env.ANTHROPIC_MODEL) ??
    nonEmpty(env.CLAUDE_MODEL) ??
    nonEmpty(env.CLAUDE_CODE_MODEL) ??
    nonEmpty(env.OPENAI_MODEL) ??
    nonEmpty(env.CODEX_MODEL) ??
    nonEmpty(env.PROJECTS_MODEL)
  )
}

function effortFromEnv(env: NodeJS.ProcessEnv): string | undefined {
  return (
    nonEmpty(env.CLAUDE_EFFORT) ??
    nonEmpty(env.CLAUDE_CODE_EFFORT) ??
    nonEmpty(env.CODEX_REASONING_EFFORT)
  )
}

async function readTailUtf8(path: string, maxBytes = 256 * 1024): Promise<string> {
  const handle = await open(path, 'r')
  try {
    const info = await handle.stat()
    const length = Math.min(info.size, maxBytes)
    if (length <= 0) return ''
    const start = Math.max(0, info.size - length)
    const buffer = Buffer.alloc(length)
    await handle.read(buffer, 0, length, start)
    return buffer.toString('utf8')
  } finally {
    await handle.close()
  }
}

/** Read the latest non-synthetic assistant model from a Claude Code JSONL transcript. */
export async function readClaudeTranscriptModel(
  claudeDir: string,
  nativeId: string
): Promise<string | undefined> {
  if (!/^[A-Za-z0-9_.:-]+$/.test(nativeId)) return undefined
  try {
    const projectsDir = join(claudeDir, 'projects')
    const dirs = await readdir(projectsDir, { withFileTypes: true })
    for (const entry of dirs) {
      if (!entry.isDirectory()) continue
      const candidate = join(projectsDir, entry.name, `${nativeId}.jsonl`)
      let tail = ''
      try {
        tail = await readTailUtf8(candidate)
      } catch {
        continue
      }
      const lines = tail.split('\n')
      for (let i = lines.length - 1; i >= 0; i -= 1) {
        const line = lines[i]?.trim()
        if (!line || !line.includes('"model"')) continue
        try {
          const parsed = JSON.parse(line) as {
            type?: unknown
            isSidechain?: unknown
            model?: unknown
            message?: { role?: unknown; model?: unknown }
          }
          if (parsed.isSidechain === true) continue
          if (
            typeof parsed.type === 'string' &&
            parsed.type !== 'assistant'
          )
            continue
          if (
            typeof parsed.message?.role === 'string' &&
            parsed.message.role !== 'assistant'
          )
            continue
          const raw =
            typeof parsed.message?.model === 'string'
              ? parsed.message.model
              : typeof parsed.model === 'string'
                ? parsed.model
                : undefined
          const clean = nonEmpty(raw)
          if (clean && !clean.includes('synthetic')) return clean
        } catch {
          // Partial line at the 256 KiB boundary or malformed JSONL line.
        }
      }
    }
  } catch {
    return undefined
  }
  return undefined
}

async function readClaudeSettingsIdentity(claudeDir: string): Promise<{
  model?: string
  reasoningEffort?: string
}> {
  try {
    const raw = await readFile(join(claudeDir, 'settings.json'), 'utf8')
    const parsed = JSON.parse(raw) as {
      model?: unknown
      effortLevel?: unknown
      reasoningEffort?: unknown
    }
    const model =
      typeof parsed.model === 'string' ? nonEmpty(parsed.model) : undefined
    const effortRaw =
      typeof parsed.effortLevel === 'string'
        ? parsed.effortLevel
        : typeof parsed.reasoningEffort === 'string'
          ? parsed.reasoningEffort
          : undefined
    const reasoningEffort = nonEmpty(effortRaw)
    return {
      ...(model ? { model } : {}),
      ...(reasoningEffort ? { reasoningEffort } : {}),
    }
  } catch {
    return {}
  }
}

async function readCodexConfigIdentity(codexDir: string): Promise<{
  model?: string
  reasoningEffort?: string
}> {
  try {
    const raw = await readFile(join(codexDir, 'config.toml'), 'utf8')
    let model: string | undefined
    let reasoningEffort: string | undefined
    for (const rawLine of raw.split('\n')) {
      const line = rawLine.trim()
      if (!line || line.startsWith('#')) continue
      if (line.startsWith('[')) break
      const m = /^(model|model_reasoning_effort)\s*=\s*(.+)$/.exec(line)
      if (!m) continue
      const key = m[1]
      const valuePart = m[2]!.replace(/\s+#.*$/, '').trim()
      const clean = nonEmpty(stripQuotes(valuePart))
      if (!clean) continue
      if (key === 'model') model = clean
      else if (key === 'model_reasoning_effort') reasoningEffort = clean
    }
    return {
      ...(model ? { model } : {}),
      ...(reasoningEffort ? { reasoningEffort } : {}),
    }
  } catch {
    return {}
  }
}

/**
 * Resolve client harness, version, model, and reasoning effort across MCP clientInfo,
 * native SessionState, env vars, ancestor process cmdlines, and harness local configs/transcripts.
 */
export async function discoverClientIdentity(
  options: DiscoverClientIdentityOptions = {}
): Promise<DiscoveredClientIdentity> {
  const env = options.env ?? process.env
  const homeDir = options.homeDir ?? nonEmpty(env.HOME) ?? homedir()
  const io = options.io ?? defaultProcessIO
  const observedHarness = normalizeObservedHarness(options.clientInfo?.name)
  const observedVersion = nonEmpty(options.clientInfo?.version)

  const stateHarness =
    options.binding?.harness && options.binding.harness !== 'unknown'
      ? (normalizeObservedHarness(options.binding.harness) ??
        options.binding.harness)
      : undefined
  const envHarness = harnessFromEnv(env)
  const knownHarness = observedHarness ?? stateHarness ?? envHarness
  const ancestor = await findHarnessAncestor(
    options.startPid ?? process.pid,
    knownHarness,
    io
  )

  const harness = knownHarness ?? ancestor?.harness
  const harnessVersion =
    observedVersion ??
    (options.binding?.version ? nonEmpty(options.binding.version) : undefined)

  const claudeDir = nonEmpty(env.CLAUDE_CONFIG_DIR) ?? join(homeDir, '.claude')
  const codexDir = nonEmpty(env.CODEX_HOME) ?? join(homeDir, '.codex')
  type PartialModelEffort = { model?: string; reasoningEffort?: string }
  const emptyIdentity: PartialModelEffort = {}
  const [transcriptModel, claudeSettings, codexConfig] = await Promise.all([
    harness === 'claude-code' && options.nativeId
      ? readClaudeTranscriptModel(claudeDir, options.nativeId)
      : Promise.resolve(undefined),
    harness === 'claude-code'
      ? readClaudeSettingsIdentity(claudeDir)
      : Promise.resolve(emptyIdentity),
    harness === 'codex'
      ? readCodexConfigIdentity(codexDir)
      : Promise.resolve(emptyIdentity),
  ])

  const current = options.preferBinding ? options.binding : undefined
  const model =
    transcriptModel ??
    nonEmpty(current?.model) ??
    ancestor?.model ??
    modelFromEnv(env) ??
    nonEmpty(options.binding?.model) ??
    (harness === 'claude-code'
      ? claudeSettings.model
      : harness === 'codex'
        ? codexConfig.model
        : undefined)

  const reasoningEffort =
    nonEmpty(current?.effort) ??
    ancestor?.reasoningEffort ??
    effortFromEnv(env) ??
    nonEmpty(options.binding?.effort) ??
    (harness === 'claude-code'
      ? claudeSettings.reasoningEffort
      : harness === 'codex'
        ? codexConfig.reasoningEffort
        : undefined)

  return {
    ...(observedHarness ? { observedHarness } : {}),
    ...(observedVersion ? { observedVersion } : {}),
    ...(harness ? { harness } : {}),
    ...(harnessVersion ? { harnessVersion } : {}),
    ...(model ? { model } : {}),
    ...(reasoningEffort ? { reasoningEffort } : {}),
    ...(ancestor ? { pid: ancestor.pid } : {}),
  }
}
