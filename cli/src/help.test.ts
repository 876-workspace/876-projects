import { describe, expect, it } from 'vitest'

import { runCli } from './cli.js'
import type { HostEnvironment } from './env.js'
import { COMMAND_TABLE } from './help.js'

// Help is answered before credentials, files or a daemon are touched.
const env = { homeDir: '/nonexistent' } as HostEnvironment

const commands = Object.entries(COMMAND_TABLE).flatMap(([group, subcommands]) =>
  [[group], ...subcommands.map((subcommand) => [group, subcommand])].map(
    (words) => words.join(' ')
  )
)

describe('eight76 --help', () => {
  it.each(commands)(
    'prints the usage of %s and exits with 0',
    async (words) => {
      for (const flag of ['--help', '-h']) {
        const lines: string[] = []
        const code = await runCli([...words.split(' '), flag], env, {
          log: (line) => lines.push(line),
        })

        expect(code).toBe(0)
        expect(lines.join('\n')).toMatch(
          new RegExp(`eight76 ${words.split(' ')[0]}\\b`)
        )
      }
    }
  )
})
