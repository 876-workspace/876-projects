import { parseArgs } from 'node:util'

import {
  formatLiveAgents,
  formatLiveOrchestrators,
  formatLiveTodos,
  LIVE_AGENT_EXPAND,
  LIVE_ORCHESTRATOR_EXPAND,
  LIVE_STATES,
  parseLiveExpand,
  type LiveList,
  type LiveState,
  type ProjectsClient,
} from '@876/projects'
import type { HostEnvironment } from './env.js'
import { resolveDelegationApi } from './daemon/delegations.js'

export const LIVE_USAGE = [
  'Usage: eight76 live [--team] [--project <id>] [--machine <machineId>] [--harness <name>]',
  '       eight76 live <id> [--state <state>]... [--todos]',
  'Both:  [--limit <n>] [--after <id>] [--expand <path>]... [--json]',
  "Page an agent's todos with --todos --after <id>.",
].join('\n')

type LiveApi = {
  organizationId: string
  projects: { live: ProjectsClient['live'] }
}

type Out = { log(message: string): void }

function parse(args: string[]) {
  try {
    const { values, positionals } = parseArgs({
      args,
      allowPositionals: true,
      options: {
        team: { type: 'boolean' },
        project: { type: 'string' },
        machine: { type: 'string' },
        harness: { type: 'string' },
        state: { type: 'string', multiple: true },
        todos: { type: 'boolean' },
        limit: { type: 'string' },
        after: { type: 'string' },
        expand: { type: 'string', multiple: true },
        json: { type: 'boolean' },
      },
    })
    const [id, ...more] = positionals
    const filtered =
      values.team || values.project || values.machine || values.harness
    const states = values.state ?? []
    const expand = values.expand ?? []
    if (
      more.length ||
      (values.limit !== undefined && !/^[1-9]\d*$/.test(values.limit)) ||
      (id === undefined && (values.todos || states.length > 0)) ||
      (id !== undefined && filtered) ||
      (values.todos && (states.length > 0 || expand.length > 0)) ||
      states.some((state) => !LIVE_STATES.includes(state as LiveState)) ||
      parseLiveExpand(
        expand,
        id === undefined ? LIVE_ORCHESTRATOR_EXPAND : LIVE_AGENT_EXPAND,
        true
      ).invalid !== null
    )
      return null
    return { values, id, states: states as LiveState[], expand }
  } catch {
    // An unknown option, or an option without its value.
    return null
  }
}

/** `eight76 live`: running work, one level at a time. */
export async function commandLive(
  env: HostEnvironment,
  out: Out,
  args: string[],
  deps: { api?: LiveApi | null } = {}
): Promise<number> {
  const parsed = parse(args)
  if (!parsed) {
    out.log(LIVE_USAGE)
    return 2
  }
  const api =
    deps.api === undefined
      ? await resolveDelegationApi(env.homeDir).catch(() => null)
      : deps.api
  if (!api) {
    out.log('No credentials: run eight76 login or connect first.')
    return 1
  }
  const { values, id, states, expand } = parsed
  const { organizationId } = api
  const { live } = api.projects
  const options = () => ({ signal: AbortSignal.timeout(10_000) })
  const limit = values.limit ? { limit: Number(values.limit) } : {}
  const page = {
    ...limit,
    ...(values.after ? { starting_after: values.after } : {}),
  }
  const paths = expand.length ? { expand } : {}

  const print = <T extends LiveList<unknown>>(
    result: {
      data: T | null
      error: { code: string; message: string } | null
    },
    format: (list: T) => string
  ): number => {
    if (result.error || !result.data) {
      out.log(
        id !== undefined && result.error?.code === 'live/not-found'
          ? `No live agent ${id}, or you cannot read its Project.`
          : `Could not read the live view: ${result.error?.message ?? 'no data'}.`
      )
      return 1
    }
    out.log(
      values.json ? JSON.stringify(result.data, null, 2) : format(result.data)
    )
    return 0
  }

  if (id === undefined)
    return print(
      await live.orchestrators.list(
        organizationId,
        {
          ...(values.team ? { scope: 'team' as const } : {}),
          ...(values.project ? { project: values.project } : {}),
          ...(values.machine ? { machine: values.machine } : {}),
          ...(values.harness ? { harness: values.harness } : {}),
          ...page,
          ...paths,
        },
        options()
      ),
      formatLiveOrchestrators
    )

  if (!values.todos) {
    const agents = await live.orchestrators.agents(
      organizationId,
      id,
      { ...(states.length ? { state: states } : {}), ...page, ...paths },
      options()
    )
    if (agents.error?.code !== 'live/not-found')
      return print(agents, formatLiveAgents)
    // The id is not an orchestrator's, so these options do not fit its todos.
    if (states.length || expand.length || values.after) {
      const todos = await live.agents.todos(
        organizationId,
        id,
        limit,
        options()
      )
      if (todos.error) return print(todos, formatLiveTodos)
      out.log(LIVE_USAGE)
      return 2
    }
  }
  return print(
    await live.agents.todos(organizationId, id, page, options()),
    formatLiveTodos
  )
}
