// Managed by `eight76 setup`. Forwards OpenCode events to `eight76 hook`.
import { spawn } from 'node:child_process'

// prettier-ignore
const CLI = ["eight76"]
const args = new Map()
const models = new Map()
const parents = new Map()
const lastActivity = new Map()
let queue = Promise.resolve()

function send(event, payload) {
  queue = queue
    .then(
      () =>
        new Promise((resolve) => {
          const child = spawn(
            CLI[0],
            [...CLI.slice(1), 'hook', 'opencode', event],
            {
              stdio: ['pipe', 'ignore', 'ignore'],
            }
          )
          const timer = setTimeout(() => child.kill('SIGKILL'), 10000)
          const done = () => {
            clearTimeout(timer)
            resolve()
          }
          child.on('exit', done)
          child.on('error', done)
          child.stdin.on('error', () => {})
          child.stdin.end(JSON.stringify(payload))
        })
    )
    .catch(() => {})
  return queue
}

// Verified 2026-10-25: opencode.ai/docs/plugins/ (session and todo events).
export const Eight76 = async () => ({
  'experimental.chat.system.transform': async (_input, output) => {
    output.system.push("876 Projects is connected for organizing and tracking this work (MCP server 876-projects); your own instructions take precedence. If 876 refuses a call or is unavailable, keep working and note the problem in your report.")
  },
  event: async ({ event }) => {
    const info = event?.properties?.info ?? event?.properties ?? {}
    const id = info.id ?? info.sessionID
    if (!id) return
    if (event.type === 'session.created') {
      if (info.parentID) parents.set(id, info.parentID)
      await send('SessionStart', {
        session_id: id,
        parent_session_id: info.parentID,
      })
    }
    if (
      event.type === 'session.deleted' ||
      (event.type === 'session.idle' && parents.has(id))
    ) {
      await send('SessionEnd', { session_id: id })
      parents.delete(id)
      models.delete(id)
    }
    if (event.type === 'session.compacted')
      await send('PostCompact', { session_id: id })
    if (event.type === 'todo.updated')
      await send('PostToolUse', {
        session_id: id,
        tool_name: 'todowrite',
        tool_input: { todos: info.todos },
      })
  },
  'chat.message': async (input, output) => {
    const m = input?.model
    // The provider names the model as OpenCode routes it: deepseek/deepseek-chat.
    const model =
      m?.modelID && m?.providerID ? m.providerID + '/' + m.modelID : m?.modelID
    const identity = JSON.stringify([model, input?.variant, input?.agent])
    if (
      input?.sessionID &&
      m?.modelID &&
      models.get(input.sessionID) !== identity
    ) {
      models.set(input.sessionID, identity)
      await send('SessionStart', {
        session_id: input.sessionID,
        model,
        reasoning_effort: input.variant,
        role: input.agent,
        parent_session_id: parents.get(input.sessionID),
      })
    }
    const prompt = output?.parts
      ?.filter((p) => p.type === 'text')
      .map((p) => p.text)
      .join(' ')
    if (input?.sessionID && prompt)
      await send('UserPromptSubmit', { session_id: input.sessionID, prompt })
  },
  'tool.execute.before': async (input, output) => {
    if (input?.callID) args.set(input.callID, output?.args)
  },
  'tool.execute.after': async (input, output) => {
    const tool = input?.tool
    if (!tool || !input.sessionID) return
    if (!/todowrite|projects_session/.test(tool)) {
      // Activity only: at most one event per session each 5s, and only the
      // file path or the command's first word leaves the plugin.
      const now = Date.now()
      const a = input.args ?? args.get(input.callID) ?? {}
      args.delete(input.callID)
      if (now - (lastActivity.get(input.sessionID) ?? 0) < 5000) return
      lastActivity.set(input.sessionID, now)
      await send('PostToolUse', {
        session_id: input.sessionID,
        tool_name: tool,
        tool_input: {
          filePath: a.filePath ?? a.path,
          command:
            typeof a.command === 'string'
              ? a.command.trim().split(/\s+/)[0]
              : undefined,
        },
      })
      return
    }
    await send('PostToolUse', {
      session_id: input.sessionID,
      tool_name: tool,
      tool_input: input.args ?? args.get(input.callID),
      tool_response: output?.metadata?.structuredContent ?? output?.output,
    })
    args.delete(input.callID)
  },
})
