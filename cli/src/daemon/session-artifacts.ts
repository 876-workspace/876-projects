import { spawn } from 'node:child_process'
import { createReadStream } from 'node:fs'
import { readdir, realpath, stat } from 'node:fs/promises'
import { basename, join } from 'node:path'

import type { AgentSession, RuntimeCapabilities } from '@876/projects'
import { parseNativeRef } from '@876/projects/agent-lineage'

import { inspectAgentToolsBuilds } from '../build-currency.js'
import { expandConfigLocation, readAccountsConfig } from './accounts.js'
import type { DaemonApi } from './api.js'
import { codexGoalState } from './codex-goal.js'
import { buildResumeMetadata, identifySession } from './resume.js'
import type { Entry } from './state.js'

export const CAPABILITY_CACHE_MS = 10 * 60_000

/** Project policies that let transcript content leave the machine. */
const UPLOADING_POLICIES = new Set(['redacted', 'raw-restricted'])

export type TranscriptUpload = (input: {
  harness: string
  nativeSessionId: string
  transcriptPath: string
  cwd: string
  executionId: string
  projectId: string
  runId: string
}) => Promise<boolean>

export type SessionFiles = {
  /** Every copy of the main file, newest first. */
  main: string[]
  /** Sub-agent files, with the agent id from the name. */
  agents: { path: string; agentId: string }[]
}

/** The tool a harness name stands for, when its session files can be read. */
export function sessionTool(harness: string): 'claude' | 'codex' | null {
  if (harness === 'claude' || harness === 'claude-code') return 'claude'
  if (harness === 'codex' || harness === 'codex-cli') return 'codex'
  return null
}

const CONFIG_FOLDER_KEYS = [
  'HOME',
  'CODEX_HOME',
  'CLAUDE_CONFIG_DIR',
  'GROK_HOME',
  'OPENCODE_DATA_DIR',
  'XDG_DATA_HOME',
] as const

/** A session id becomes part of a path, so it may not name another folder. */
export const isPlainSessionId = (id: string) =>
  /^[\w.-]+$/.test(id) && !/^\.+$/.test(id)

/** Only the folders of an environment, which can hold credentials. */
export function configFolderEnv(
  env: Record<string, string> | undefined
): Record<string, string> {
  const picked: Record<string, string> = {}
  for (const key of CONFIG_FOLDER_KEYS) {
    const value = env?.[key]
    if (typeof value === 'string' && value.trim()) picked[key] = value
  }
  return picked
}

/** Where OpenCode keeps its database, from an environment. */
export function opencodeDataDir(
  env: Readonly<Record<string, string | undefined>>
): string | null {
  if (env.OPENCODE_DATA_DIR) return env.OPENCODE_DATA_DIR
  if (env.XDG_DATA_HOME) return join(env.XDG_DATA_HOME, 'opencode')
  return env.HOME ? join(env.HOME, '.local', 'share', 'opencode') : null
}

/** The tool folder that a launch used, from its non-secret environment. */
export function launchConfigDir(
  harness: string,
  env: Readonly<Record<string, string | undefined>> | null | undefined
): string | null {
  if (!env) return null
  const inHome = (name: string) => (env.HOME ? join(env.HOME, name) : null)
  if (harness === 'opencode') return opencodeDataDir(env)
  if (harness === 'grok') return env.GROK_HOME || inHome('.grok')
  const tool = sessionTool(harness)
  if (tool === 'claude') return env.CLAUDE_CONFIG_DIR || inHome('.claude')
  if (tool === 'codex') return env.CODEX_HOME || inHome('.codex')
  return null
}

/** The tool folder of a session: its launch's, or the one its hook reported. */
export function sessionConfigDir(
  harness: string,
  entry: {
    launch: { installEnv?: Record<string, string> } | null
    configDir?: string
  }
): string | null {
  return (
    launchConfigDir(harness, entry.launch?.installEnv) ??
    entry.configDir ??
    null
  )
}

/** The folder of the session that this process runs in, from its environment. */
export function configDirField(
  nativeRef: string,
  env: Readonly<Record<string, string | undefined>>
): { configDir?: string } {
  const ref = parseNativeRef(nativeRef)
  const configDir = ref ? launchConfigDir(ref.harness, env) : null
  return configDir ? { configDir } : {}
}

export const entriesOf = (dir: string) =>
  readdir(dir, { withFileTypes: true }).catch(() => [])

/**
 * The folders of a tool on this machine: the launch's own, those of the
 * configured accounts, and the default ones. A folder that is not configured
 * is not ours to read.
 */
export async function toolFolders(
  homeDir: string,
  tool: 'claude' | 'codex' | 'grok',
  configDir: string | null | undefined
): Promise<string[]> {
  const config = await readAccountsConfig(homeDir).catch(() => null)
  const configured = Object.values(config?.instances ?? {}).flatMap(
    (instance) =>
      (sessionTool(instance.harness) ?? instance.harness) === tool &&
      instance.configDir
        ? [expandConfigLocation(instance.configDir, homeDir)]
        : []
  )
  const defaults =
    tool === 'claude'
      ? [join(homeDir, '.claude'), join(homeDir, '.config', 'claude')]
      : [join(homeDir, `.${tool}`)]
  const found = new Set<string>()
  for (const dir of [
    ...(configDir ? [configDir] : []),
    ...configured,
    ...defaults,
  ]) {
    const real = await realpath(dir).catch(() => null)
    if (real) found.add(real)
  }
  return [...found]
}

type Rollout = {
  path: string
  /** The local day in the name or folder, as `2026-11-09`. */
  day: string | null
}

/**
 * Every session file in a Codex folder. A compressed `.jsonl.zst` file is not
 * among them: the oldest Node version that this tool supports cannot read it.
 */
async function codexRollouts(folder: string): Promise<Rollout[]> {
  const found: Rollout[] = []
  const take = (dir: string, name: string, folderDay: string | null) => {
    if (!name.startsWith('rollout-') || !name.endsWith('.jsonl')) return
    const day = /^rollout-(\d{4}-\d{2}-\d{2})T/.exec(name)?.[1] ?? folderDay
    found.push({ path: join(dir, name), day })
  }
  const root = join(folder, 'sessions')
  for (const year of await entriesOf(root))
    for (const month of await entriesOf(join(root, year.name)))
      for (const day of await entriesOf(join(root, year.name, month.name))) {
        const dir = join(root, year.name, month.name, day.name)
        for (const file of await entriesOf(dir))
          take(dir, file.name, `${year.name}-${month.name}-${day.name}`)
      }
  const archive = join(folder, 'archived_sessions')
  for (const file of await entriesOf(archive)) take(archive, file.name, null)
  return found
}

type CodexMeta = { id: string; parentId: string | null }

/** The first line never changes, so each file is opened once. */
const codexMetas = new Map<string, CodexMeta | null>()
/** Codex writes its own instructions into the first line. */
const FIRST_LINE_BYTES = 1024 * 1024

async function codexMeta(path: string): Promise<CodexMeta | null> {
  const known = codexMetas.get(path)
  if (known !== undefined) return known
  let line = ''
  for await (const chunk of createReadStream(path, {
    encoding: 'utf8',
    end: FIRST_LINE_BYTES,
  })) {
    line += chunk
    if (line.includes('\n')) break
  }
  // A line without its end is still being written.
  const end = line.indexOf('\n')
  if (end < 0) return null
  let meta: CodexMeta | null = null
  try {
    const { type, payload } = JSON.parse(line.slice(0, end))
    if (type === 'session_meta' && typeof payload?.id === 'string')
      meta = {
        id: payload.id,
        parentId:
          typeof payload.parent_thread_id === 'string'
            ? payload.parent_thread_id
            : null,
      }
  } catch {
    // Not a session file.
  }
  codexMetas.set(path, meta)
  return meta
}

/** The day after, because the names hold local time and the clock may pass midnight. */
const nextDay = (time: number) =>
  new Date(time + 86_400_000).toISOString().slice(0, 10)

/** The files of the sessions that a session started, and of those they started. */
async function codexSubagents(
  rollouts: Rollout[],
  parentId: string,
  mainFiles: string[]
): Promise<SessionFiles['agents']> {
  if (mainFiles.length === 0) return []
  const mains = rollouts.filter(({ path }) => mainFiles.includes(path))
  const from = mains.map(({ day }) => day ?? '').sort()[0]!
  const written = await Promise.all(
    mainFiles.map(async (path) => (await stat(path)).mtimeMs)
  )
  const until = nextDay(Math.max(...written))
  const children = new Map<string, { path: string; agentId: string }[]>()
  for (const { path, day } of rollouts) {
    if (mainFiles.includes(path) || (day && (day < from || day > until)))
      continue
    const meta = await codexMeta(path).catch(() => null)
    if (!meta?.parentId || meta.id === meta.parentId) continue
    const siblings = children.get(meta.parentId) ?? []
    siblings.push({ path, agentId: meta.id })
    children.set(meta.parentId, siblings)
  }
  const found: SessionFiles['agents'] = []
  const open = [parentId]
  const seen = new Set(open)
  for (let id = open.pop(); id !== undefined; id = open.pop())
    for (const child of children.get(id) ?? []) {
      found.push(child)
      if (seen.has(child.agentId)) continue
      seen.add(child.agentId)
      open.push(child.agentId)
    }
  return found
}

/** Finds every file that a session left on this machine. */
export async function findSessionFiles(input: {
  homeDir: string
  harness: string
  nativeSessionId: string
  /** The folder this launch used, when known. It is searched first. */
  configDir?: string | null
}): Promise<SessionFiles> {
  const { nativeSessionId } = input
  const main = new Map<string, number>()
  const agents: SessionFiles['agents'] = []
  const tool = sessionTool(input.harness)
  if (!tool || !isPlainSessionId(nativeSessionId)) return { main: [], agents }
  const addMain = async (path: string) => {
    const info = await stat(path).catch(() => null)
    if (info?.isFile()) main.set(path, info.mtimeMs)
  }
  const folders = await toolFolders(input.homeDir, tool, input.configDir)
  if (tool === 'claude')
    for (const folder of folders)
      for (const project of await entriesOf(join(folder, 'projects'))) {
        if (!project.isDirectory()) continue
        const root = join(folder, 'projects', project.name)
        await addMain(join(root, `${nativeSessionId}.jsonl`))
        const subagents = join(root, nativeSessionId, 'subagents')
        const files = await readdir(subagents, {
          withFileTypes: true,
          recursive: true,
        }).catch(() => [])
        for (const file of files)
          if (file.isFile() && file.name.endsWith('.jsonl'))
            agents.push({
              path: join(file.parentPath, file.name),
              agentId: basename(file.name, '.jsonl').replace(/^agent-/, ''),
            })
      }
  else {
    const rollouts = (await Promise.all(folders.map(codexRollouts))).flat()
    for (const { path } of rollouts)
      if (path.endsWith(`-${nativeSessionId}.jsonl`)) await addMain(path)
    agents.push(
      ...(await codexSubagents(rollouts, nativeSessionId, [...main.keys()]))
    )
  }
  return {
    main: [...main].sort(([, a], [, b]) => b - a).map(([path]) => path),
    agents,
  }
}

/**
 * Hands the transcript to the existing capture path (`876-projects-capture`),
 * which owns reading, redaction and upload; the daemon has no second reader.
 */
export const uploadWithCaptureCli: TranscriptUpload = async (input) => {
  const repo = inspectAgentToolsBuilds()?.repoDir
  if (!repo) return false
  const payload =
    input.harness === 'codex' || input.harness === 'codex-cli'
      ? { hook_event_name: 'Stop', session_id: input.nativeSessionId }
      : { hook_event_name: 'SessionEnd', session_id: input.nativeSessionId }
  const child = spawn(
    process.execPath,
    [
      join(repo, 'mcp', 'dist', 'capture-cli.js'),
      'hook',
      input.harness,
      payload.hook_event_name,
    ],
    {
      cwd: input.cwd,
      env: {
        ...process.env,
        PROJECTS_EXECUTION_ID: input.executionId,
        PROJECTS_PROJECT_ID: input.projectId,
        PROJECTS_RUN_ID: input.runId,
      },
      stdio: ['pipe', 'ignore', 'ignore'],
    }
  )
  child.stdin.end(
    JSON.stringify({
      ...payload,
      transcript_path: input.transcriptPath,
      cwd: input.cwd,
    })
  )
  return await new Promise((resolve) => {
    const timer = setTimeout(() => {
      child.kill('SIGKILL')
      resolve(false)
    }, 60_000)
    child.on('error', () => resolve(false))
    child.on('exit', (code) => {
      clearTimeout(timer)
      resolve(code === 0)
    })
  })
}

export type SessionArtifactsOptions = {
  homeDir: string
  api: () => DaemonApi | null
  upload?: TranscriptUpload
  now?: () => number
}

/**
 * Builds the runtime-binding metadata a finished session leaves behind:
 * how to resume it and where its transcript is. Transcript content is
 * uploaded only when the edition allows it, the organization enabled
 * transcript capture and the project policy permits content.
 */
export function createSessionArtifacts(options: SessionArtifactsOptions) {
  const now = options.now ?? Date.now
  const upload = options.upload ?? uploadWithCaptureCli
  let cached: { at: number; value: RuntimeCapabilities | null } | null = null

  async function capabilities(api: DaemonApi) {
    if (cached && now() - cached.at < CAPABILITY_CACHE_MS) return cached.value
    const value = (await api.capabilities?.()) ?? null
    cached = { at: now(), value }
    return value
  }

  return async (
    entry: Pick<
      Entry,
      'nativeRef' | 'launch' | 'cwd' | 'executionId' | 'configDir'
    >,
    session: Pick<AgentSession, 'projectId' | 'runId'> | null
  ): Promise<Record<string, unknown> | null> => {
    const identity = identifySession(entry)
    if (!identity) return null
    const metadata: Record<string, unknown> = {}
    const resume = buildResumeMetadata(identity, entry.cwd)
    if (resume) metadata.resume = resume
    else
      metadata.resumeUnavailable = `no verified resume command for ${identity.harness}`
    const files = await findSessionFiles({
      homeDir: options.homeDir,
      ...identity,
      configDir: sessionConfigDir(identity.harness, entry),
    })
    const transcriptPath = files.main[0] ?? null
    // Only a worker that was asked for a goal can be missing one.
    if (
      entry.launch?.goalRequested &&
      (identity.harness === 'codex' || identity.harness === 'codex-cli')
    )
      metadata.goal = await codexGoalState(transcriptPath)
    if (!transcriptPath) return metadata
    metadata.transcriptPath = transcriptPath

    const api = options.api()
    if (!api || !session || !entry.executionId) return metadata
    const caps = await capabilities(api)
    if (!caps?.transcriptUpload) return metadata
    if (!(await api.transcriptCaptureEnabled?.())) return metadata
    const policy = await api.capturePolicy?.(session.projectId)
    if (!policy || !UPLOADING_POLICIES.has(policy)) return metadata
    metadata.transcriptUpload = (await upload({
      ...identity,
      transcriptPath,
      cwd: entry.cwd,
      executionId: entry.executionId,
      projectId: session.projectId,
      runId: session.runId,
    }).catch(() => false))
      ? 'uploaded'
      : 'failed'
    return metadata
  }
}
