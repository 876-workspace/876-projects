import { resolve } from 'node:path'

import { daemonPaths, ensureDaemon } from '@876/projects/agent-daemon'
import type { DaemonClient } from '@876/projects/agent-daemon'
import { resolveAncestorEntry } from '@876/projects/agent-lineage'

import type { HostEnvironment } from '../env.js'
import { daemonEntryOf } from './hook.js'
import { resolveDelegationApi, type DelegationApi } from './delegations.js'

export const RUN_USAGE =
  'Usage: eight76 run <profile>|--harness <h> --model <m> --name <name> [--cwd <dir>] [--brief <id>] [--report <path>] [--parent <id>] [--max-runtime <ms>] [--json] -- [prompt args]'

export type RunArgs = {
  profile?: string
  harness?: string
  model?: string
  effort?: string
  name: string
  cwd: string
  brief?: string
  report?: string
  parent?: string
  maxRuntimeMs?: number
  json: boolean
  prompt: string
}

const VALUE_FLAGS = [
  '--harness',
  '--model',
  '--effort',
  '--name',
  '--cwd',
  '--brief',
  '--report',
  '--parent',
  '--max-runtime',
  '--profile',
] as const

/** Parses `run` arguments; returns the message to print when they are unusable. */
export function parseRunArgs(
  argv: string[],
  cwd: string
): RunArgs | { error: string } {
  const split = argv.indexOf('--')
  const flags = split < 0 ? argv : argv.slice(0, split)
  const prompt = (split < 0 ? [] : argv.slice(split + 1)).join(' ').trim()
  const values: Record<string, string> = {}
  const positional: string[] = []
  for (let index = 0; index < flags.length; index++) {
    const flag = flags[index]!
    if (flag === '--json') continue
    if ((VALUE_FLAGS as readonly string[]).includes(flag)) {
      const value = flags[++index]
      if (!value || value.startsWith('--'))
        return { error: `${flag} needs a value.` }
      values[flag] = value
    } else if (flag.startsWith('--'))
      return { error: `Unknown option ${flag}.` }
    else positional.push(flag)
  }
  const profile = positional[0] ?? values['--profile']
  if (positional.length > 1)
    return { error: `Unexpected argument ${positional[1]}.` }
  if (!values['--name']) return { error: '--name is required.' }
  if (!profile && !(values['--harness'] && values['--model']))
    return { error: 'Name a profile, or pass --harness and --model.' }
  if (profile && (values['--harness'] || values['--model']))
    return { error: 'Use a profile, or --harness with --model, not both.' }
  if (!values['--brief'] && !prompt)
    return { error: 'Pass --brief <id> or the prompt after --.' }
  const maxRuntime = values['--max-runtime']
  if (maxRuntime && !/^\d+$/.test(maxRuntime))
    return { error: '--max-runtime takes milliseconds.' }
  return {
    ...(profile ? { profile } : {}),
    ...(values['--harness'] ? { harness: values['--harness'] } : {}),
    ...(values['--model'] ? { model: values['--model'] } : {}),
    ...(values['--effort'] ? { effort: values['--effort'] } : {}),
    name: values['--name'],
    cwd: resolve(cwd, values['--cwd'] ?? '.'),
    ...(values['--brief'] ? { brief: values['--brief'] } : {}),
    ...(values['--report'] ? { report: values['--report'] } : {}),
    ...(values['--parent'] ? { parent: values['--parent'] } : {}),
    ...(maxRuntime ? { maxRuntimeMs: Number(maxRuntime) } : {}),
    json: argv.includes('--json'),
    prompt,
  }
}

export type RunDeps = {
  api?: DelegationApi | null
  /** The calling Execution when none is passed: the environment, then the ancestor harness. */
  parentExecutionId?: () => Promise<string | undefined>
  client?: () => Promise<Pick<DaemonClient, 'call'> | null>
  cwd?: string
}

/**
 * `eight76 run`: creates the Execution for a worker and hands it to the local
 * daemon, which runs preflight, spawns it in its own process group, records
 * the process on the Execution's binding and tells the parent when it ends.
 */
export async function commandRun(
  env: HostEnvironment,
  out: { log(message: string): void },
  argv: string[],
  deps: RunDeps = {}
): Promise<number> {
  const args = parseRunArgs(argv, deps.cwd ?? process.cwd())
  if ('error' in args) {
    out.log(args.error)
    out.log(RUN_USAGE)
    return 2
  }
  const api =
    deps.api === undefined ? await resolveDelegationApi(env.homeDir) : deps.api
  if (!api) {
    out.log('No credentials: run eight76 login or connect first.')
    return 1
  }
  const parentExecutionId =
    args.parent ??
    (await (
      deps.parentExecutionId ??
      (async () =>
        process.env.PROJECTS_EXECUTION_ID ??
        (await resolveAncestorEntry(env.homeDir))?.executionId)
    )())
  if (!parentExecutionId) {
    out.log(
      'No calling execution found: pass --parent <executionId> or set PROJECTS_EXECUTION_ID.'
    )
    return 2
  }
  const target = args.profile
    ? { profile: args.profile }
    : {
        harness: args.harness!,
        model: args.model!,
        ...(args.effort ? { effort: args.effort } : {}),
      }
  const created = await api.projects.delivery.delegations.create(
    api.organizationId,
    {
      parentExecutionId,
      title: args.name,
      ...(args.brief ? { briefId: args.brief } : { task: args.prompt }),
      target,
    }
  )
  if (created.error) {
    out.log(`Error: ${created.error.message}`)
    return 1
  }
  const client = deps.client
    ? await deps.client()
    : await ensureDaemon({
        homeDir: env.homeDir,
        daemonEntry: daemonEntryOf(process.argv[1] ?? ''),
        env: process.env,
        startTimeoutMs: 3000,
      })
  if (!client) {
    out.log(
      `No local daemon is running (${daemonPaths(env.homeDir).socket}); nothing was started. Run eight76 daemon start.`
    )
    return 1
  }
  const executionId = created.data.executionId
  let started
  try {
    started = await client.call('delegation.start', {
      executionId,
      cwd: args.cwd,
      ...(args.report ? { reportPath: args.report } : {}),
      ...(args.maxRuntimeMs ? { maxRuntimeMs: args.maxRuntimeMs } : {}),
    })
  } catch (error) {
    out.log(
      `Could not start ${args.name}: ${error instanceof Error ? error.message : String(error)}`
    )
    return 1
  }
  if (!started.ok) {
    out.log(
      args.json
        ? JSON.stringify({ ok: false, executionId, error: started.error })
        : started.error
    )
    return 1
  }
  out.log(
    args.json
      ? JSON.stringify({ ok: true, executionId, state: started.state })
      : `${args.name}: ${started.state === 'running' ? 'started' : 'queued'} as ${executionId} on profile ${started.profile}. You will get a notice when it ends${args.report ? ' and when its report is ready' : ''}.`
  )
  return 0
}
