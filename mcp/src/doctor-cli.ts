import { formatDoctor, runDoctor } from './doctor.js'

async function main() {
  const result = await runDoctor({ env: process.env })
  process.stdout.write(`${formatDoctor(result)}\n`)
  process.exitCode = result.ready ? 0 : 1
}

void main().catch((error) => {
  process.stderr.write(
    `[876 Projects doctor] ${error instanceof Error ? error.message : 'failed'}\n`
  )
  process.exitCode = 1
})
