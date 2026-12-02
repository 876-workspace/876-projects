import {
  createDaemonClient,
  daemonPaths,
  type DaemonClient,
} from '@876/projects/agent-daemon'
import { readState } from '@876/projects/agent-session-state'
import type { HostEnvironment } from './env.js'

/** The harness waits on this hook; it answers within a second or lets the edit through. */
export const PATH_CHECK_BUDGET_MS = 1000

/** Edit tools: Claude Edit/Write/MultiEdit/NotebookEdit, Codex apply_patch, agy file writers. */
const EDIT_TOOLS = new Set([
  'edit',
  'write',
  'multiedit',
  'notebookedit',
  'apply_patch',
  'applypatch',
  'write_to_file',
  'replace_file_content',
  'multi_replace_file_content',
  'edit_file',
  'create_file',
])

const PATH_KEYS = [
  'file_path',
  'filePath',
  'notebook_path',
  'path',
  'TargetFile',
  'target_file',
  'targetFile',
]
const PATCH_KEYS = ['command', 'input', 'patch', 'diff']
const PATCH_FILE = /^\*\*\* (?:Add|Update|Delete) File: (.+)$|^\*\*\* Move to: (.+)$/gm

const rec = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}

/** The files an edit tool is about to change; empty for any other tool. */
export function editedPaths(payload: unknown): string[] {
  const body = rec(payload)
  const tool = String(body.tool_name ?? body.toolName ?? '').toLowerCase()
  if (!EDIT_TOOLS.has(tool.replace(/^.*__/, ''))) return []
  const input = rec(body.tool_input ?? body.toolInput ?? body.input)
  const paths = new Set<string>()
  for (const key of PATH_KEYS) {
    const value = input[key]
    if (typeof value === 'string' && value.trim()) paths.add(value.trim())
  }
  for (const key of PATCH_KEYS) {
    const value = input[key]
    const text = Array.isArray(value) ? value.join('\n') : value
    if (typeof text !== 'string') continue
    for (const match of text.matchAll(PATCH_FILE)) {
      const found = (match[1] ?? match[2])?.trim()
      if (found) paths.add(found)
    }
  }
  return [...paths]
}

export type PathHookDeps = {
  client?: DaemonClient
  sessionId?: (nativeId: string | undefined) => Promise<string | undefined>
  budgetMs?: number
}

export type PathHookResult = { code: 0 | 2; stderr?: string }

/**
 * `eight76 hook path-check`: the PreToolUse command for edit tools. Asks the
 * local daemon (a socket call, no API call per edit) and blocks with one line
 * when the path is claimed. It fails open: a missing, slow or erroring daemon,
 * unreadable input or a tool that is not an edit all let the edit through.
 */
export async function runPathCheckHook(
  env: HostEnvironment,
  stdin: string,
  deps: PathHookDeps = {}
): Promise<PathHookResult> {
  const budget = deps.budgetMs ?? PATH_CHECK_BUDGET_MS
  let payload: unknown
  try {
    payload = JSON.parse(stdin)
  } catch {
    return { code: 0 }
  }
  const paths = editedPaths(payload)
  if (paths.length === 0) return { code: 0 }
  const body = rec(payload)
  const cwd = typeof body.cwd === 'string' && body.cwd ? body.cwd : process.cwd()
  const nativeId =
    typeof body.session_id === 'string'
      ? body.session_id
      : typeof body.sessionId === 'string'
        ? body.sessionId
        : undefined
  const work = async (): Promise<PathHookResult> => {
    const sessionId =
      (await (deps.sessionId
        ? deps.sessionId(nativeId)
        : nativeId
          ? readState(env.homeDir, nativeId).then((state) => state?.sessionId)
          : undefined)) ?? process.env.PROJECTS_EXECUTION_ID
    const client =
      deps.client ??
      createDaemonClient(daemonPaths(env.homeDir, process.env).socket)
    const verdict = await client.call(
      'paths.check',
      { ...(sessionId ? { sessionId } : {}), cwd, paths },
      budget
    )
    if (verdict.decision === 'block' && verdict.line)
      return { code: 2, stderr: verdict.line }
    return verdict.line ? { code: 0, stderr: verdict.line } : { code: 0 }
  }
  let timer: NodeJS.Timeout | undefined
  const failOpen = new Promise<PathHookResult>((resolve) => {
    timer = setTimeout(() => resolve({ code: 0 }), budget)
    timer.unref?.()
  })
  try {
    return await Promise.race([work().catch((): PathHookResult => ({ code: 0 })), failOpen])
  } finally {
    if (timer) clearTimeout(timer)
  }
}

/** Reads the hook payload from stdin without waiting on a harness that leaves it open. */
export function readHookStdin(
  stream: NodeJS.ReadableStream = process.stdin,
  waitMs = 300
): Promise<string> {
  return new Promise((resolve) => {
    let data = ''
    const done = () => resolve(data)
    const timer = setTimeout(done, waitMs)
    timer.unref?.()
    stream.setEncoding('utf8')
    stream.on('data', (chunk) => {
      data += chunk
      // A hook payload is one JSON document; stop as soon as it parses.
      try {
        JSON.parse(data)
        clearTimeout(timer)
        done()
      } catch {
        /* keep reading */
      }
    })
    stream.on('end', () => {
      clearTimeout(timer)
      done()
    })
    stream.on('error', () => {
      clearTimeout(timer)
      done()
    })
  })
}
