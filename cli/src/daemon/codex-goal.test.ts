import { describe, expect, it } from 'vitest'

import { codexGoalState } from './codex-goal.js'

describe('codexGoalState', () => {
  it('returns created for a custom_tool_call named create_goal', async () => {
    const content = [
      JSON.stringify({ type: 'session_meta', payload: { id: 'cx1' } }),
      JSON.stringify({
        type: 'response_item',
        payload: { type: 'custom_tool_call', name: 'create_goal' },
      }),
    ].join('\n')
    expect(
      await codexGoalState('/fake/rollout.jsonl', async () => content)
    ).toBe('created')
  })

  it('returns created for an event_msg with payload.type thread_goal_updated', async () => {
    const content = [
      JSON.stringify({
        type: 'event_msg',
        payload: { type: 'thread_goal_updated' },
      }),
    ].join('\n')
    expect(
      await codexGoalState('/fake/rollout.jsonl', async () => content)
    ).toBe('created')
  })

  it('returns missing when the file has neither record', async () => {
    const content = [
      JSON.stringify({ type: 'session_meta', payload: { id: 'cx1' } }),
      JSON.stringify({
        type: 'response_item',
        payload: { type: 'function_call', name: 'read_file' },
      }),
      JSON.stringify({
        type: 'event_msg',
        payload: { type: 'turn_completed', note: 'no goal call here' },
      }),
    ].join('\n')
    expect(
      await codexGoalState('/fake/rollout.jsonl', async () => content)
    ).toBe('missing')
  })

  it('returns unknown for a null path or unreadable file', async () => {
    expect(await codexGoalState(null)).toBe('unknown')
    expect(
      await codexGoalState('/missing/rollout.jsonl', async () => {
        throw new Error('ENOENT')
      })
    ).toBe('unknown')
  })

  it('skips malformed lines containing goal and still detects valid records', async () => {
    const content = [
      '{ malformed json with goal in it',
      JSON.stringify({
        type: 'response_item',
        payload: { type: 'function_call', name: 'create_goal' },
      }),
    ].join('\n')
    expect(
      await codexGoalState('/fake/rollout.jsonl', async () => content)
    ).toBe('created')
    expect(
      await codexGoalState(
        '/fake/rollout.jsonl',
        async () => '{ malformed json with goal in it\n'
      )
    ).toBe('missing')
  })
})
