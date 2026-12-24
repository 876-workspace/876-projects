import { access, constants } from 'node:fs/promises'
import { join } from 'node:path'

import { sanitizeActivityText } from '@876/projects/agent-activity'

import type { HostEnvironment } from '../env.js'
import { resolveRouteAccount } from './accounts.js'
import type { InstallRoute } from './launch-target.js'
import {
  readerFailureCause,
  readerTimeoutMs,
  readHarnessUsage,
  runnerEnvironment,
  type RunCommand,
  type RunResult,
} from './usage-collector.js'
import { profileEnvironment } from './usage-snapshot.js'

const OUTPUT_LINES = 10
const LINE_MAX = 300
const SECRET_ENV_NAME = /token|secret|password|credential|authorization/i

/** Names only. Grok's check must not print a secret-looking name either. */
function displayedEnvNames(names: string[], harness: string): string {
  const shown =
    harness === 'grok'
      ? names.map((name) => (SECRET_ENV_NAME.test(name) ? '[withheld]' : name))
      : names
  return [...shown].sort().join(', ') || 'none'
}

/** The text a harness wraps in its JSON answer (`result` or `response`), else the output itself. */
function answerOf(output: string): string {
  try {
    const { result, response } = JSON.parse(output) as {
      result?: unknown
      response?: unknown
    }
    const answer = result ?? response
    return typeof answer === 'string' ? answer : output
  } catch {
    return output
  }
}

/** The first lines of a reader's output, without URLs or secrets. */
const firstLines = (text: string): string[] =>
  answerOf(text)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, OUTPUT_LINES)
    .map(
      (line) =>
        `  ${sanitizeActivityText(line.replace(/https?:\/\/\S+/gi, '[url]'), LINE_MAX) ?? '[withheld]'}`
    )

async function binaryPath(
  command: string,
  env: NodeJS.ProcessEnv,
  separator: string
): Promise<string> {
  for (const dir of (env.PATH ?? '').split(separator).filter(Boolean)) {
    const path = join(dir, command)
    if (
      await access(path, constants.X_OK).then(
        () => true,
        () => false
      )
    )
      return path
  }
  return 'not found on PATH'
}

/**
 * Runs one account's usage reader exactly as the collector does and prints how:
 * argv, environment variable names (never values), directory, exit and output.
 * Nothing is recorded.
 */
export async function diagnoseUsageReader(input: {
  host: HostEnvironment
  out: { log(message: string): void }
  run: RunCommand
  name: string
  route: InstallRoute
  now: number
}): Promise<number> {
  const { host, out, route } = input
  const env = profileEnvironment(route, host.homeDir)
  const resolved = await resolveRouteAccount(
    host,
    { ...route, env },
    { readOnly: true }
  )
  const timeoutMs = readerTimeoutMs(route.harness)
  out.log(
    `reader ${route.harness} · install ${input.name} · account ${resolved.label} (${resolved.accountRef}) · timeout ${timeoutMs / 1000}s`
  )

  let first: RunResult | undefined
  const run: RunCommand = async (command, options) => {
    const childEnv = runnerEnvironment(host, options.env)
    const started = Date.now()
    const result = await input.run(command, options)
    first ??= result
    // Grok's protocol answer can name the signed-in person. The parsed
    // reading is printed below; the raw output is not.
    const outputLines = route.harness === 'grok' ? ['  [withheld]'] : null
    out.log(
      [
        `argv: ${JSON.stringify(command)}`,
        `binary: ${await binaryPath(command[0]!, childEnv, host.pathSeparator)}`,
        `cwd: ${options.cwd ?? process.cwd()}`,
        `env set by the install: ${displayedEnvNames(Object.keys(options.env), route.harness)}`,
        `env passed: ${displayedEnvNames(Object.keys(childEnv), route.harness)}`,
        `exit: ${result.exitCode ?? 'none'} · ${Date.now() - started} ms · timed out: ${result.timedOut ? 'yes' : 'no'} · spawn error: ${result.spawnError ?? 'none'}`,
        'stdout:',
        ...(outputLines ?? firstLines(result.stdout)),
        'stderr:',
        ...(outputLines ?? firstLines(result.stderr)),
      ].join('\n')
    )
    return result
  }
  const result = await readHarnessUsage(
    {
      harness: route.harness,
      model: route.model,
      accountRef: resolved.accountRef,
      account: resolved.label,
      confidence: resolved.confidence,
      env,
      apiKeyEnv: resolved.instance?.apiKeyEnv,
      usageSource: resolved.instance?.usageSource,
    },
    { host, run, now: input.now, timeoutMs }
  )
  if (result.status === 'read') {
    out.log(
      `result: read · ${
        result.rows
          .map((row) => {
            const reset =
              row.resetsAt === null
                ? 'unknown'
                : new Date(row.resetsAt * 1000).toISOString()
            return `${row.bucket}/${row.windowKind} ${row.usedPercent ?? '?'}% used, resets ${reset}`
          })
          .join(', ') || 'no windows'
      }`
    )
    return 0
  }
  const message =
    'message' in result && result.message ? `: ${result.message}` : ''
  out.log(
    `result: ${result.status}${first ? ` (${readerFailureCause(first)})` : ''}${message}`
  )
  return 1
}
