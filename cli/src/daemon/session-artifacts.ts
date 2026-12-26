import { spawn } from 'node:child_process'
import { readdir, realpath, stat } from 'node:fs/promises'
import { basename, join } from 'node:path'

import type { AgentSession, RuntimeCapabilities } from '@876/projects'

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

const CONFIG_FOLDER_KEYS = ['HOME', 'CODEX_HOME', 'CLAUDE_CONFIG_DIR'] as const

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

/** The tool folder that a launch used, from its non-secret environment. */
export function launchConfigDir(
  harness: string,
  env: Record<string, string> | null | undefined
): string | null {
  const tool = sessionTool(harness)
  if (!tool || !env) return null
  const dir = tool === 'claude' ? env.CLAUDE_CONFIG_DIR : env.CODEX_HOME
  return dir || (env.HOME ? join(env.HOME, `.${tool}`) : null)
}

const entriesOf = (dir: string) =>
  readdir(dir, { withFileTypes: true }).catch(() => [])

/**
 * The folders of a tool on this machine: the launch's own, those of the
 * configured accounts, and the default ones. A folder that is not configured
 * is not ours to read.
 */
async function toolFolders(
  homeDir: string,
  tool: 'claude' | 'codex',
  configDir: string | null | undefined
): Promise<string[]> {
  const config = await readAccountsConfig(homeDir).catch(() => null)
  const configured = Object.values(config?.instances ?? {}).flatMap(
    (instance) =>
      sessionTool(instance.harness) === tool && instance.configDir
        ? [expandConfigLocation(instance.configDir, homeDir)]
        : []
  )
  const defaults =
    tool === 'claude'
      ? [join(homeDir, '.claude'), join(homeDir, '.config', 'claude')]
      : [join(homeDir, '.codex')]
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
  // The id becomes part of a path, so it may not name another folder.
  if (
    !tool ||
    !/^[\w.-]+$/.test(nativeSessionId) ||
    /^\.+$/.test(nativeSessionId)
  )
    return { main: [], agents }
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
  else
    for (const folder of folders) {
      const root = join(folder, 'sessions')
      for (const year of await entriesOf(root))
        for (const month of await entriesOf(join(root, year.name)))
          for (const day of await entriesOf(join(root, year.name, month.name)))
            for (const file of await entriesOf(
              join(root, year.name, month.name, day.name)
            ))
              if (
                file.name.endsWith('.jsonl') &&
                file.name.includes(nativeSessionId)
              )
                await addMain(
                  join(root, year.name, month.name, day.name, file.name)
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
    entry: Pick<Entry, 'nativeRef' | 'launch' | 'cwd' | 'executionId'>,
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
      configDir: launchConfigDir(identity.harness, entry.launch?.installEnv),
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
