/**
 * The tool call that a check before a tool reads. Each tool sends it in its own
 * form and takes a refusal in its own form, both read 2027-01-01:
 * code.claude.com/docs/en/hooks, learn.chatgpt.com/docs/hooks (Codex),
 * geminicli.com/docs/hooks/reference and antigravity.google/docs/hooks.
 * Grok runs the hooks of Claude Code, sends `toolName`, `toolInput` and
 * `sessionId`, and takes the same refusal (`~/.grok/docs/user-guide/10-hooks.md`).
 */
export type ToolCall = {
  name: string
  input: Record<string, unknown>
  cwd?: string
  /** The id of the conversation in its tool. */
  nativeId?: string
  /** The answer, printed with exit code 0, with which the tool refuses the call. */
  refuse: (reason: string) => object
}

export const rec = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}

const str = (value: unknown): string | undefined =>
  typeof value === 'string' && value ? value : undefined

const refuseClaude = (reason: string) => ({
  hookSpecificOutput: {
    hookEventName: 'PreToolUse',
    permissionDecision: 'deny',
    permissionDecisionReason: reason,
  },
})
/** Gemini CLI and agy. agy ignores any exit code but 0. */
const refuseDecision = (reason: string) => ({ decision: 'deny', reason })

/** agy sends `toolCall`, and reaches most MCP tools through `call_mcp_tool`. */
function agyCall(body: Record<string, unknown>): ToolCall {
  const call = rec(body.toolCall)
  const args = rec(call.args)
  const viaMcp = call.name === 'call_mcp_tool'
  return {
    name: viaMcp
      ? `mcp_${String(args.ServerName)}_${String(args.ToolName)}`
      : String(call.name ?? ''),
    input: viaMcp ? rec(args.Arguments) : args,
    cwd: str(body.cwd),
    nativeId: str(body.conversationId),
    refuse: refuseDecision,
  }
}

export function readToolCall(payload: unknown): ToolCall {
  const body = rec(payload)
  if (body.toolCall) return agyCall(body)

  const name = String(body.tool_name ?? body.toolName ?? '')
  // Gemini CLI names an MCP tool with one underscore, the others with two.
  const gemini =
    body.hook_event_name === 'BeforeTool' || /^mcp_(?!_)/.test(name)
  return {
    name,
    input: rec(body.tool_input ?? body.toolInput ?? body.input),
    cwd: str(body.cwd),
    nativeId: str(body.session_id) ?? str(body.sessionId),
    refuse: gemini ? refuseDecision : refuseClaude,
  }
}
