import { checkRecordWrite } from '@876/projects/work-lints'

import type { CliOutput } from './cli.js'
import { readHookStdin } from './hook-stdin.js'

const rec = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}

type RecordCall = {
  /** The arguments of `projects_write`. */
  input: Record<string, unknown>
  /** The answer with which this harness refuses the call. */
  refuse: (reason: string) => object
}

const refuseClaude = (reason: string) => ({
  hookSpecificOutput: {
    hookEventName: 'PreToolUse',
    permissionDecision: 'deny',
    permissionDecisionReason: reason,
  },
})
const refuseGemini = (reason: string) => ({ decision: 'deny', reason })

/** The `projects_write` call a harness is about to make; null for any other. */
function recordCall(payload: unknown): RecordCall | null {
  const body = rec(payload)
  const name = String(body.tool_name ?? '')
  // Claude Code and Codex.
  if (/^mcp__.*876.*__projects_write$/.test(name))
    return { input: rec(body.tool_input), refuse: refuseClaude }
  // Gemini CLI.
  if (/^mcp_.*876.*_projects_write$/.test(name))
    return { input: rec(body.tool_input), refuse: refuseGemini }
  // agy: through its MCP tool, or by name when the server loads eagerly.
  const call = rec(body.toolCall)
  const args = rec(call.args)
  if (/^mcp_.*876.*_projects_write$/.test(String(call.name)))
    return { input: args, refuse: refuseGemini }
  if (
    call.name === 'call_mcp_tool' &&
    String(args.ServerName).includes('876') &&
    args.ToolName === 'projects_write'
  )
    return { input: rec(args.Arguments), refuse: refuseGemini }
  return null
}

/**
 * `eight76 hook record-check`: the hook before `projects_write`. Answers with
 * the harness's refusal and every problem of every item, or with nothing. It
 * reads no login and no network, and it lets the call through on any error.
 */
export function recordCheckAnswer(stdin: string): string | null {
  try {
    const call = recordCall(JSON.parse(stdin))
    if (!call || !Array.isArray(call.input.items)) return null
    const { resource, action, items } = call.input
    const lines = items.flatMap((item, index) =>
      checkRecordWrite(
        String(resource),
        String(action),
        rec(rec(item).input)
      ).map((problem) =>
        items.length > 1 ? `Item ${index + 1}: ${problem}` : problem
      )
    )
    if (!lines.length) return null
    return JSON.stringify(
      call.refuse(['876 record standard not met.', ...lines].join('\n'))
    )
  } catch {
    return null
  }
}

export async function commandRecordCheck(out: CliOutput): Promise<number> {
  const answer = recordCheckAnswer(await readHookStdin())
  if (answer) out.log(answer)
  return 0
}
