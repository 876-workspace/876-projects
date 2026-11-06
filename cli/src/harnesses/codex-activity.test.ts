import { describe, expect, it, vi } from 'vitest'

import {
  CodexActivityObserver,
  type CodexActivityUpdate,
} from './codex-activity.js'

const line = (event: unknown) => `${JSON.stringify(event)}\n`

describe('Codex JSONL activity', () => {
  it('maps reasoning, commands, file changes, reads and searches without exposing inputs', async () => {
    const updates = vi.fn(async (_input: CodexActivityUpdate) => undefined)
    let now = 10_000
    const observer = new CodexActivityObserver(updates, () => now)
    const events = [
      { type: 'agent_reasoning', text: 'private reasoning content' },
      {
        type: 'exec_command_begin',
        command:
          'pnpm vitest run src/private.test.ts sk_live_12345678901234567890',
      },
      { type: 'patch_apply_begin', path: '/Users/alice/private/secret.ts' },
      { type: 'read_file_begin', path: '/Users/alice/private/credentials.env' },
      { type: 'search_begin', query: 'customer private data' },
    ]
    for (const event of events) {
      observer.push(line(event))
      await vi.waitFor(() =>
        expect(updates).toHaveBeenCalledTimes(events.indexOf(event) + 1)
      )
      now += 5000
    }
    const sent = updates.mock.calls.map(([input]) => input)
    expect(sent.map((input) => input.activity)).toMatchObject([
      { text: 'Thinking', kind: 'thinking', source: 'harness' },
      { text: 'Running a package script', kind: 'running', source: 'tool' },
      { text: 'Editing secret.ts', kind: 'editing', source: 'tool' },
      { text: 'Reading credentials.env', kind: 'reading', source: 'tool' },
      { text: 'Searching code', kind: 'searching', source: 'tool' },
    ])
    const serialized = JSON.stringify(sent)
    for (const privateValue of [
      'private reasoning content',
      'vitest run',
      'Users/alice',
      'customer private data',
      'sk_live_',
    ])
      expect(serialized).not.toContain(privateValue)
  })

  it('routes update_plan function calls through the existing tasks and plan activity shape', async () => {
    const updates = vi.fn(async (_input: CodexActivityUpdate) => undefined)
    const observer = new CodexActivityObserver(updates)
    observer.push(
      line({
        type: 'item.started',
        item: {
          type: 'function_call',
          name: 'update_plan',
          arguments: JSON.stringify({
            plan: [
              { step: 'Inspect source', status: 'completed' },
              {
                step: 'Write secure activity tests',
                status: 'in_progress',
              },
            ],
          }),
        },
      })
    )

    await vi.waitFor(() => expect(updates).toHaveBeenCalledTimes(1))
    expect(updates).toHaveBeenCalledWith({
      tasks: [
        { title: 'Inspect source', status: 'done' },
        { title: 'Write secure activity tests', status: 'in_progress' },
      ],
      activity: expect.objectContaining({
        text: 'Write secure activity tests',
        title: 'Write secure activity tests',
        kind: 'editing',
        source: 'plan',
      }),
    })
  })

  it('throttles each agent to five seconds while allowing a kind change after one second', async () => {
    const updates = vi.fn(async (_input: CodexActivityUpdate) => undefined)
    let now = 10_000
    const observer = new CodexActivityObserver(updates, () => now)
    observer.push(line({ type: 'read_file_begin', path: '/tmp/a.ts' }))
    await vi.waitFor(() => expect(updates).toHaveBeenCalledTimes(1))

    now += 400
    observer.push(line({ type: 'read_file_begin', path: '/tmp/b.ts' }))
    await Promise.resolve()
    expect(updates).toHaveBeenCalledTimes(1)

    now += 500
    observer.push(line({ type: 'patch_apply_begin', path: '/tmp/c.ts' }))
    await Promise.resolve()
    expect(updates).toHaveBeenCalledTimes(1)

    now += 200
    observer.push(line({ type: 'patch_apply_begin', path: '/tmp/c.ts' }))
    await vi.waitFor(() => expect(updates).toHaveBeenCalledTimes(2))

    now += 4000
    observer.push(line({ type: 'patch_apply_begin', path: '/tmp/d.ts' }))
    await Promise.resolve()
    expect(updates).toHaveBeenCalledTimes(2)

    now += 1000
    observer.push(line({ type: 'patch_apply_begin', path: '/tmp/d.ts' }))
    await vi.waitFor(() => expect(updates).toHaveBeenCalledTimes(3))
  })

  it('swallows delivery failures and ignores malformed lines', async () => {
    const update = vi.fn(async () => {
      throw new Error('offline')
    })
    const observer = new CodexActivityObserver(update)
    observer.push('not-json\n')
    observer.push(line({ type: 'agent_reasoning' }))
    await vi.waitFor(() => expect(update).toHaveBeenCalledTimes(1))
  })
})
