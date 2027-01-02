/**
 * The agent sessions that run on this machine: the pid registry checked
 * against `/proc`, the managed workers of the engine, and the sub-agents that
 * the state file of each one names.
 */
import { statSync } from 'node:fs'
import { readdir, stat } from 'node:fs/promises'
import { dirname, join } from 'node:path'

import { parseNativeRef } from '@876/projects/agent-lineage'
import {
  readState,
  sessionsDir,
  type SessionState,
} from '@876/projects/agent-session-state'

import type { HookHarness } from '../../integration/hook-normalize.js'
import { isHolderAlive } from '../proc-stat.js'
import {
  isPlainSessionId,
  sessionConfigDir,
  toolFolders,
} from '../session-artifacts.js'
import type { Entry } from '../state.js'
import { claudeProjectDirNames } from '../taps/attach.js'
import { scanPidRegistry } from '../watcher.js'
import type { MirroredSession } from './source.js'

/** How often every project folder is searched for a transcript not found. */
const SEARCH_AGAIN_MS = 60_000

export type SessionToMirror = MirroredSession & {
  /** Null for a sub-agent, which has no process of its own. */
  process: 'running' | null
  /** False until the transcript was seen: then nothing is said about activity. */
  hasTranscript: boolean
  /** What a new `bind` of this session says; for a sub-agent, of its parent. */
  binding: {
    executionId: string
    managed: boolean
    pid: number
    startTime: string
    threadRef?: string
  }
  /** Set for a sub-agent: where its end is written. */
  parent?: { transcriptFile: string; toolUseId?: string }
}

/** A session with a process of its own, before its files are looked for. */
type Root = {
  executionId: string
  nativeSessionId: string
  cwd: string
  configDir: string | null
  binding: SessionToMirror['binding']
}

export type SessionListOptions = {
  homeDir: string
  /** The journal entries of the engine. */
  entries: () => Iterable<Entry>
  now?: () => number
}

const isClaude = (harness: string | null | undefined) =>
  harness === 'claude' || harness === 'claude-code'

const isFile = (path: string) =>
  stat(path).then(
    (info) => info.isFile(),
    () => false
  )

type Located = {
  file: string
  configDir: string
  found: boolean
  /** The folders of the tool, and when all their projects were searched. */
  folders: string[]
  at: number
}

export function createSessionList(options: SessionListOptions) {
  const now = options.now ?? Date.now
  const located = new Map<string, Located>()
  const states = new Map<
    string,
    { stamp: string; state: SessionState | null }
  >()

  /** The state file of a session, read again only once it was written. */
  async function stateOf(nativeId: string): Promise<SessionState | null> {
    const file = join(sessionsDir(options.homeDir), `${nativeId}.json`)
    const info = statSync(file, { throwIfNoEntry: false })
    if (!info) return null
    const stamp = `${info.mtimeMs}:${info.size}:${info.ino}`
    const held = states.get(nativeId)
    if (held?.stamp === stamp) return held.state
    const state = await readState(options.homeDir, nativeId).catch(() => null)
    states.set(nativeId, { stamp, state })
    return state
  }

  /** `<config folder>/projects/<folder>/<id>.jsonl`, found once. */
  async function locate(root: Root): Promise<Located> {
    const held = located.get(root.nativeSessionId)
    if (held?.found) return held

    const name = `${root.nativeSessionId}.jsonl`
    const folders =
      held?.folders ??
      (await toolFolders(options.homeDir, 'claude', root.configDir))
    const names = root.cwd ? claudeProjectDirNames(root.cwd) : []
    // A session can change its directory, so now and then all are looked at.
    const searchAll = !held || now() - held.at >= SEARCH_AGAIN_MS
    const keep = (file: string, configDir: string, found: boolean) => {
      const at = searchAll ? now() : held.at
      const result = { file, configDir, found, folders, at }
      located.set(root.nativeSessionId, result)
      return result
    }
    // The folder of its directory costs a few looks, so it is tried each time.
    for (const folder of folders)
      for (const project of names) {
        const file = join(folder, 'projects', project, name)
        if (await isFile(file)) return keep(file, folder, true)
      }
    for (const folder of searchAll ? folders : []) {
      const projects = await readdir(join(folder, 'projects')).catch(() => [])
      for (const project of projects) {
        const file = join(folder, 'projects', project, name)
        if (await isFile(file)) return keep(file, folder, true)
      }
    }
    const configDir = root.configDir ?? join(options.homeDir, '.claude')
    const guess = join(configDir, 'projects', names.at(-1) ?? '-', name)
    return keep(guess, configDir, false)
  }

  /** Processes with a session of their own, keyed by the 876 session. */
  async function roots(): Promise<Map<string, Root>> {
    const result = new Map<string, Root>()
    const add = (root: Root) => {
      if (
        isPlainSessionId(root.nativeSessionId) &&
        !result.has(root.executionId)
      )
        result.set(root.executionId, root)
    }

    for (const entry of options.entries()) {
      const ref = entry.nativeRef ? parseNativeRef(entry.nativeRef) : null
      if (
        !entry.managed ||
        entry.phase !== 'running' ||
        !entry.executionId ||
        entry.pid === null ||
        !entry.startTime ||
        !ref ||
        !isClaude(ref.harness) ||
        !(await isHolderAlive(entry.pid, entry.startTime))
      )
        continue
      add({
        executionId: entry.executionId,
        nativeSessionId: ref.nativeSessionId,
        cwd: entry.cwd,
        configDir: sessionConfigDir('claude', entry),
        binding: {
          executionId: entry.executionId,
          managed: true,
          pid: entry.pid,
          startTime: entry.startTime,
          ...(entry.threadRef ? { threadRef: entry.threadRef } : {}),
        },
      })
    }

    for (const entry of await scanPidRegistry(options.homeDir)) {
      if (!isClaude(entry.harness)) continue
      if (!(await isHolderAlive(entry.pid, entry.startTime))) continue
      const state = isPlainSessionId(entry.nativeSessionId)
        ? await stateOf(entry.nativeSessionId)
        : null
      // The state file follows a session that moved; the registry may not.
      const executionId = state?.sessionId ?? entry.executionId
      if (!executionId) continue
      add({
        executionId,
        nativeSessionId: entry.nativeSessionId,
        cwd: entry.cwd,
        configDir: entry.configDir ?? null,
        binding: {
          executionId,
          managed: false,
          pid: entry.pid,
          startTime: entry.startTime,
        },
      })
    }
    return result
  }

  return async function list(): Promise<SessionToMirror[]> {
    const sessions = new Map<string, SessionToMirror>()
    const running = await roots()
    for (const root of running.values()) {
      const transcript = await locate(root)
      const harness: HookHarness = 'claude-code'
      const base = {
        nativeSessionId: root.nativeSessionId,
        harness,
        configDir: transcript.configDir,
        cwd: root.cwd,
        binding: root.binding,
      }
      sessions.set(root.executionId, {
        ...base,
        executionId: root.executionId,
        transcriptFile: transcript.file,
        hasTranscript: transcript.found,
        process: 'running',
      })

      const state = await stateOf(root.nativeSessionId)
      const toolUses = Object.entries(state?.childToolUses ?? {})
      for (const [agentId, executionId] of Object.entries(
        state?.children ?? {}
      )) {
        if (running.has(executionId) || !isPlainSessionId(agentId)) continue
        const transcriptFile = join(
          dirname(transcript.file),
          root.nativeSessionId,
          'subagents',
          `agent-${agentId}.jsonl`
        )
        const toolUseId = toolUses.find(([, owner]) => owner === agentId)?.[0]
        sessions.set(executionId, {
          ...base,
          executionId,
          agentId,
          transcriptFile,
          hasTranscript: await isFile(transcriptFile),
          process: null,
          parent: {
            transcriptFile: transcript.file,
            ...(toolUseId ? { toolUseId } : {}),
          },
        })
      }
    }
    return [...sessions.values()]
  }
}

export type SessionWithoutSource = { executionId: string; harness: string }

/** The running sessions of tools that no `ToolSource` reads yet. */
export async function listWithoutSource(
  options: Pick<SessionListOptions, 'homeDir' | 'entries'>
): Promise<SessionWithoutSource[]> {
  const found = new Map<string, string>()
  const add = async (
    executionId: string | null | undefined,
    harness: string | undefined,
    pid: number,
    startTime: string
  ) => {
    if (
      executionId &&
      harness &&
      !isClaude(harness) &&
      (await isHolderAlive(pid, startTime))
    )
      found.set(executionId, harness)
  }
  for (const entry of options.entries()) {
    if (!entry.managed || entry.phase !== 'running') continue
    if (entry.pid === null || !entry.startTime || !entry.nativeRef) continue
    const ref = parseNativeRef(entry.nativeRef)
    await add(entry.executionId, ref?.harness, entry.pid, entry.startTime)
  }
  for (const entry of await scanPidRegistry(options.homeDir))
    await add(entry.executionId, entry.harness, entry.pid, entry.startTime)
  return [...found].map(([executionId, harness]) => ({ executionId, harness }))
}
