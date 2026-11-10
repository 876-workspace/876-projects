import { readFile } from 'node:fs/promises'

export type GoalState = 'created' | 'missing' | 'unknown'

export async function codexGoalState(
  rolloutPath: string | null,
  read = (p: string) => readFile(p, 'utf8')
): Promise<GoalState> {
  if (!rolloutPath) return 'unknown'
  let text: string
  try {
    text = await read(rolloutPath)
  } catch {
    return 'unknown'
  }
  for (const line of text.split('\n')) {
    if (!line.includes('goal')) continue
    try {
      const record = JSON.parse(line) as {
        type?: string
        payload?: { type?: string; name?: string }
      }
      const p = record.payload
      if (
        record.type === 'response_item' &&
        (p?.type === 'function_call' || p?.type === 'custom_tool_call') &&
        p.name === 'create_goal'
      )
        return 'created'
      if (
        record.type === 'event_msg' &&
        typeof p?.type === 'string' &&
        p.type.includes('goal')
      )
        return 'created'
    } catch {
      /* skip malformed lines */
    }
  }
  return 'missing'
}
