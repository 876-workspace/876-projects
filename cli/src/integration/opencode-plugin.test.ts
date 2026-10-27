import { EventEmitter } from 'node:events'
import { expect, it } from 'vitest'
import { opencodePluginSource } from './hook-config.js'

it('forwards ordered OpenCode root, prompt, model/effort, todos and native child lifecycle', async () => {
  const calls: { event: string; payload: Record<string, unknown> }[] = []
  const spawn = (_command: string, argv: string[]) => {
    const child = new EventEmitter()
    const stdin = Object.assign(new EventEmitter(), {
      end(body: string) {
        calls.push({ event: argv.at(-1)!, payload: JSON.parse(body) })
        queueMicrotask(() => child.emit('exit', 0))
      },
    })
    return Object.assign(child, { stdin, kill() {} })
  }
  const source = opencodePluginSource(['eight76'])
    .replace("import { spawn } from 'node:child_process'", '')
    .replace('export const Eight76', 'const Eight76')
  const create = new Function('spawn', `${source}\nreturn Eight76`)(spawn)
  const plugin = await create()
  const system = { system: [] as string[] }
  await plugin['experimental.chat.system.transform']({}, system)
  expect(system.system).toEqual([
    'Use the 876 Projects MCP server and follow its instructions for work tracking and guidance.',
  ])
  const event = (type: string, properties: object) =>
    plugin.event({ event: { type, properties } })
  await event('session.created', { info: { id: 'root' } })
  await plugin['chat.message'](
    { sessionID: 'root', model: { modelID: 'model' }, variant: 'high' },
    { parts: [{ type: 'text', text: 'First prompt' }] }
  )
  await event('todo.updated', {
    sessionID: 'root',
    todos: [{ content: 'Work', status: 'pending' }],
  })
  await event('session.created', { info: { id: 'child', parentID: 'root' } })
  await event('session.idle', { sessionID: 'root' })
  await event('session.idle', { sessionID: 'child' })
  await event('session.deleted', { info: { id: 'root' } })
  expect(calls).toEqual([
    { event: 'SessionStart', payload: { session_id: 'root' } },
    {
      event: 'SessionStart',
      payload: { session_id: 'root', model: 'model', reasoning_effort: 'high' },
    },
    {
      event: 'UserPromptSubmit',
      payload: { session_id: 'root', prompt: 'First prompt' },
    },
    {
      event: 'PostToolUse',
      payload: {
        session_id: 'root',
        tool_name: 'todowrite',
        tool_input: { todos: [{ content: 'Work', status: 'pending' }] },
      },
    },
    {
      event: 'SessionStart',
      payload: { session_id: 'child', parent_session_id: 'root' },
    },
    { event: 'SessionEnd', payload: { session_id: 'child' } },
    { event: 'SessionEnd', payload: { session_id: 'root' } },
  ])
})
