import { hostEnvironmentFromProcess } from '../env.js'
import { commandDaemon } from './commands.js'

/**
 * Entry point of the always-on daemon (`dist/daemon.js`). It is a separate
 * bundle from the CLI so it does not load every harness, hook and Projects
 * resource module, which keeps its idle memory small.
 */
void commandDaemon(
  hostEnvironmentFromProcess(),
  { log: (message) => console.log(message) },
  ['run']
).then((code) => {
  process.exitCode = code
})
