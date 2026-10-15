import { describe, expect, it } from 'vitest'
import { museTodoSnapshots } from './muse'

function record(todos: unknown, sessionId = 'native-1') {
  return {
    sequence: 1,
    recorded_at: 1000_000_000,
    schema_version: 1,
    stream: { kind: 'session', id: sessionId },
    payload_type: 'runtime.session',
    payload: {
      event: {
        kind: 'assistant_tool_calls_committed',
        tool_calls: [{ name: 'write_todos', args: JSON.stringify({ todos }) }],
      },
    },
  }
}

describe('Muse native checklist extraction', () => {
  it('extracts committed todo snapshots and preserves invalid raw titles', () => {
    const snapshots = museTodoSnapshots(
      record([
        { text: 'Implement phase 1: authorization', status: 'completed' },
        { text: 'Map Muse events', status: 'in_progress' },
      ]),
      'native-1'
    )
    expect(snapshots).toEqual([
      {
        revision: 1,
        tasks: [
          {
            externalTaskId: expect.stringMatching(/^title:[a-f0-9]{64}$/),
            title: 'Implement phase 1: authorization',
            content: 'Implement phase 1: authorization',
            status: 'completed',
            position: 0,
          },
          {
            externalTaskId: expect.stringMatching(/^title:[a-f0-9]{64}$/),
            title: 'Map Muse events',
            content: 'Map Muse events',
            status: 'in-progress',
            position: 1,
          },
        ],
      },
    ])
  })
  it('ignores other native sessions and uncommitted requests', () => {
    expect(museTodoSnapshots(record([]), 'native-1', 1001)).toEqual([])
    expect(museTodoSnapshots(record([], 'other'), 'native-1')).toEqual([])
    const value = record([])
    value.payload.event.kind = 'model_request_configured'
    expect(museTodoSnapshots(value, 'native-1')).toEqual([])
  })
  it('unwraps committed retained records without extracting unrelated tool arguments', () => {
    const value = record([{ text: 'Map Muse events', status: 'pending' }])
    expect(
      museTodoSnapshots(
        {
          retained_frame: true,
          children: [{ record_json: JSON.stringify(value) }],
        },
        'native-1'
      )
    ).toHaveLength(1)
    value.payload.event.tool_calls[0]!.name = 'exec_command'
    expect(museTodoSnapshots(value, 'native-1')).toEqual([])
  })
})
