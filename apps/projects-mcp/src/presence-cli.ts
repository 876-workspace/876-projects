import { createProjectsOperatorClient } from './server.js'
import { validateConfig } from './config.js'
import { runChildCommand } from './capture/process-presence.js'

function warn(message: string) {
  process.stderr.write(`${message}\n`)
}

async function main() {
  const argv = process.argv.slice(2)
  const separator = argv.indexOf('--')
  const commandArgs = separator >= 0 ? argv.slice(separator + 1) : []
  const [command, ...args] = commandArgs
  if (!command) {
    warn('Usage: 876-projects-presence -- <command> [args...]')
    process.exitCode = 2
    return
  }

  let config
  let client
  try {
    config = validateConfig(process.env)
    client = createProjectsOperatorClient(config)
  } catch {
    warn('[876 Projects presence] config; command continues.')
  }

  process.exitCode = await runChildCommand(command, args, {
    ...(config && client ? { config, client } : {}),
    warn,
  })
}

void main().catch(() => {
  warn('[876 Projects presence] command; command continues.')
  process.exitCode = 1
})
