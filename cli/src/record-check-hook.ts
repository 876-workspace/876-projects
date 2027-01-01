import { checkRecordWrite } from '@876/projects/work-lints'

import type { CliOutput } from './cli.js'
import { readToolCall, rec } from './hook-call.js'
import { readHookStdin } from './hook-stdin.js'

/** A call of `projects_write` on the 876 server, in the form of any tool. */
const PROJECTS_WRITE = /^mcp_{1,2}.*876.*_{1,2}projects_write$/

/**
 * `eight76 hook record-check`: the hook before `projects_write`. Answers with
 * the harness's refusal and every problem of every item, or with nothing. It
 * reads no login and no network, and it lets the call through on any error.
 */
export function recordCheckAnswer(stdin: string): string | null {
  try {
    const call = readToolCall(JSON.parse(stdin))
    if (!PROJECTS_WRITE.test(call.name) || !Array.isArray(call.input.items))
      return null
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
