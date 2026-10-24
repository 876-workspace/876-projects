// Managed by `eight76 setup`. Forwards OpenCode events to `eight76 hook`.
import { spawn } from 'node:child_process'

const CLI = ["eight76"]
const args = new Map()
const models = new Map()

function send(event, payload) {
  try {
    const child = spawn(CLI[0], [...CLI.slice(1), 'hook', 'opencode', event], {
      stdio: ['pipe', 'ignore', 'ignore'],
    })
    const timer = setTimeout(() => child.kill('SIGKILL'), 2000)
    child.on('exit', () => clearTimeout(timer))
    child.on('error', () => clearTimeout(timer))
    child.stdin.on('error', () => {})
    child.stdin.end(JSON.stringify(payload))
  } catch {}
}

export const Eight76 = async () => ({
  event: async ({ event }) => {
    const info = event?.properties?.info ?? event?.properties ?? {}
    const id = info.id ?? info.sessionID
    if (!id) return
    if (event.type === 'session.created') send('SessionStart', { session_id: id })
    if (event.type === 'session.deleted') send('SessionEnd', { session_id: id })
    if (event.type === 'session.compacted') send('PostCompact', { session_id: id })
  },
  'chat.message': async (input) => {
    const m = input?.model
    if (input?.sessionID && m?.modelID && models.get(input.sessionID) !== m.modelID) {
      models.set(input.sessionID, m.modelID)
      send('SessionStart', { session_id: input.sessionID, model: m.modelID, source: 'observed' })
    }
  },
  'tool.execute.before': async (input, output) => {
    if (input?.callID) args.set(input.callID, output?.args)
  },
  'tool.execute.after': async (input, output) => {
    const tool = input?.tool
    if (!tool || !input.sessionID) return
    if (!/todowrite|session_start/.test(tool)) return
    send('PostToolUse', {
      session_id: input.sessionID,
      tool_name: tool,
      tool_input: input.args ?? args.get(input.callID),
      tool_response: output?.metadata?.structuredContent ?? output?.output,
    })
    args.delete(input.callID)
  },
})
