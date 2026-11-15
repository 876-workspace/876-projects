import { spawn } from 'node:child_process'
import { constants } from 'node:os'

const [jobClass, key, separator, ...command] = process.argv.slice(2)
if (!jobClass || !key || separator !== '--' || !command.length) {
  console.error('Usage: node scripts/heavy.mjs <class> <key> -- command…')
  process.exitCode = 1
} else {
  const direct = process.env.EIGHT76_HEAVY_ACTIVE === '1'
  const run = (file, args, fallback) => {
    const child = spawn(file, args, { stdio: 'inherit' })
    const interrupt = () => child.kill('SIGINT')
    const terminate = () => child.kill('SIGTERM')
    process.on('SIGINT', interrupt)
    process.on('SIGTERM', terminate)
    const cleanup = () => {
      process.off('SIGINT', interrupt)
      process.off('SIGTERM', terminate)
    }
    child.once('error', (error) => {
      cleanup()
      if (fallback && error.code === 'ENOENT') run(command[0], command.slice(1), false)
      else { console.error(`Heavy command failed: ${error.message}`); process.exitCode = 127 }
    })
    child.once('exit', (code, signal) => {
      cleanup()
      const signalNumber = signal ? constants.signals[signal] : undefined
      process.exitCode = code ?? (signalNumber ? 128 + signalNumber : 1)
    })
  }
  run(direct ? command[0] : 'eight76', direct ? command.slice(1) : ['heavy', '--class', jobClass, '--key', key, '--', ...command], !direct)
}
