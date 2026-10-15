import { z } from 'zod'
import { createHash } from 'node:crypto'
import type { SyncRunTasksInput } from '@876/projects'

const todoSchema = z.object({
  text: z.string().trim().min(1).max(300),
  status: z.enum([
    'pending',
    'in_progress',
    'completed',
    'cancelled',
    'canceled',
  ]),
})
const recordSchema = z.object({
  sequence: z.number().int().positive(),
  recorded_at: z.number().int().positive(),
  schema_version: z.literal(1),
  stream: z.object({ kind: z.literal('session'), id: z.string() }),
  payload_type: z.literal('runtime.session'),
  payload: z.object({
    event: z.object({
      kind: z.literal('assistant_tool_calls_committed'),
      tool_calls: z.array(z.object({ name: z.string(), args: z.string() })),
    }),
  }),
})

/** Verified Muse session.jsonl contract; extract only committed todo arguments. */
export function museTodoSnapshots(
  value: unknown,
  externalSessionId: string,
  assignmentStartedAt = 0
): Array<{ tasks: SyncRunTasksInput['tasks']; revision: number }> {
  if (
    value &&
    typeof value === 'object' &&
    'retained_frame' in value &&
    'children' in value
  ) {
    const children = z
      .array(z.object({ record_json: z.string() }))
      .safeParse(value.children)
    if (!children.success) return []
    return children.data.flatMap((child) => {
      try {
        return museTodoSnapshots(
          JSON.parse(child.record_json),
          externalSessionId,
          assignmentStartedAt
        )
      } catch {
        return []
      }
    })
  }
  const row = recordSchema.safeParse(value)
  if (
    !row.success ||
    row.data.stream.id !== externalSessionId ||
    Math.floor(row.data.recorded_at / 1_000_000) < assignmentStartedAt
  )
    return []
  return row.data.payload.event.tool_calls.flatMap((call) => {
    if (call.name !== 'write_todos') return []
    let args: unknown
    try {
      args = JSON.parse(call.args)
    } catch {
      return []
    }
    const parsed = z
      .object({ todos: z.array(todoSchema).max(100) })
      .safeParse(args)
    if (!parsed.success) return []
    return [
      {
        revision: row.data.sequence,
        tasks: parsed.data.todos.map((todo, position) => ({
          externalTaskId: `title:${createHash('sha256').update(todo.text).digest('hex')}`,
          title: todo.text,
          content: todo.text,
          status:
            todo.status === 'in_progress'
              ? ('in-progress' as const)
              : ['cancelled', 'canceled'].includes(todo.status)
                ? ('canceled' as const)
                : (todo.status as 'pending' | 'completed'),
          position,
        })),
      },
    ]
  })
}
