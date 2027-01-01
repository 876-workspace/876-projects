/**
 * The `eight76` process, built as `dist/cli.js`. A queued `eight76 heavy` waits
 * inside its own process for as long as the queue takes, so that group loads
 * only the heavy module: the whole CLI costs about four times the memory. The
 * record and path checks run before every write of a record or a file, so they
 * are as light.
 * Keep static imports here light.
 */
import { homedir } from 'node:os'

import { dropOtherSessionVariables } from '@876/projects/agent-lineage'

import { staleCliBuildWarning } from './build-currency.js'
import type { CliOutput } from './cli.js'
import { hostEnvironmentFromProcess } from './env.js'
import { localToolsRepo } from './local-tools-paths.js'

const argv = process.argv.slice(2)
const [group, command] = argv

// Hooks stay silent; every other command warns once when this build predates
// the sources.
if (group !== 'hook') {
  const warning = staleCliBuildWarning(undefined, localToolsRepo(homedir()))
  if (warning) console.error(warning)
}

const out: CliOutput = {
  log: (message: string) => console.log(message),
  error: (message: string) => console.error(message),
}

async function run(): Promise<number> {
  // The record check asks for no session.
  if (!(group === 'hook' && command === 'record-check'))
    await dropOtherSessionVariables()
  const env = hostEnvironmentFromProcess()
  if (group === 'heavy') {
    const { commandHeavy } = await import('./heavy.js')
    return commandHeavy(env, out, argv.slice(1))
  }
  if (group === 'hook' && command === 'record-check') {
    const { commandRecordCheck } = await import('./record-check-hook.js')
    return commandRecordCheck(out)
  }
  if (group === 'hook' && command === 'path-check') {
    const { commandPathCheck } = await import('./path-check-hook.js')
    return commandPathCheck(env, out)
  }
  const { runCli } = await import('./cli.js')
  return runCli(argv, env, out)
}

void run().then(
  (code) => {
    process.exitCode = code
    // A harness may leave stdin open; hooks must never linger.
    if (group === 'hook') process.exit(0)
  },
  (error) => {
    console.error('eight76 failed:', error)
    process.exitCode = 1
  }
)
