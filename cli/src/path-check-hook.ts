// Not the `agent-daemon` barrel: its schemas would double the start of this check.
import {
  createDaemonClient,
  type DaemonClient,
} from '@876/projects/agent-daemon/client'
import { daemonPaths } from '@876/projects/agent-daemon/protocol'
import { readState } from '@876/projects/agent-session-state'
import type { CliOutput } from './cli.js'
import type { HostEnvironment } from './env.js'
import { readToolCall, type ToolCall } from './hook-call.js'
import { readHookStdin } from './hook-stdin.js'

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
  'write_file',
  'create_file',
])

const PATH_KEYS = [
  'file_path',
  'filePath',
  'notebook_path',
  'path',
  'Path',
  'TargetFile',
  'target_file',
  'targetFile',
]
const PATCH_KEYS = ['command', 'input', 'patch', 'diff']
const PATCH_FILE = /^\*\*\* (?:Add|Update|Delete) File: (.+)$|^\*\*\* Move to: (.+)$/gm

/** The files an edit tool is about to change; empty for any other tool. */
export function editedPaths({ name, input }: ToolCall): string[] {
  if (!EDIT_TOOLS.has(name.toLowerCase().replace(/^.*__/, ''))) return []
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

/** `stdout` is the refusal in the form of the tool; `stderr` a warning. */
export type PathHookResult = { stdout?: string; stderr?: string }

/**
 * `eight76 hook path-check`: the PreToolUse command for edit tools. Asks the
 * local daemon (a socket call, no API call per edit) and refuses with one line
 * when the path is claimed. It fails open: a missing, slow or erroring daemon,
 * unreadable input or a tool that is not an edit all let the edit through.
 */
export async function runPathCheckHook(
  env: HostEnvironment,
  stdin: string,
  deps: PathHookDeps = {}
): Promise<PathHookResult> {
  const budget = deps.budgetMs ?? PATH_CHECK_BUDGET_MS
  let call: ToolCall
  try {
    call = readToolCall(JSON.parse(stdin))
  } catch {
    return {}
  }
  const paths = editedPaths(call)
  if (paths.length === 0) return {}
  const cwd = call.cwd ?? process.cwd()
  const { nativeId } = call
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
      return { stdout: JSON.stringify(call.refuse(verdict.line)) }
    return verdict.line ? { stderr: verdict.line } : {}
  }
  let timer: NodeJS.Timeout | undefined
  const failOpen = new Promise<PathHookResult>((resolve) => {
    timer = setTimeout(() => resolve({}), budget)
    timer.unref?.()
  })
  try {
    return await Promise.race([
      work().catch((): PathHookResult => ({})),
      failOpen,
    ])
  } finally {
    if (timer) clearTimeout(timer)
  }
}

export async function commandPathCheck(
  env: HostEnvironment,
  out: CliOutput
): Promise<number> {
  const result = await runPathCheckHook(env, await readHookStdin())
  if (result.stderr) out.error?.(result.stderr)
  if (result.stdout) out.log(result.stdout)
  return 0
}
