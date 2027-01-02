import { spawnSync } from 'node:child_process'
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { buildDelegatedHarnessCommand } from './command.js'
import { workerPromptInput } from './worker-prompt-input.js'

const prompt = 'PRIVATE BRIEF: "quoted" \n unicode π\n' + 'x'.repeat(256 * 1024)

describe('delegated worker prompt input', () => {
  it
    .skipIf(process.platform === 'win32')
    .each(['claude', 'codex', 'agy', 'opencode'] as const)(
    'passes the full %s prompt through stdin without putting it in the spawned argv',
    async (harness) => {
      const home = await mkdtemp(join(tmpdir(), 'worker-prompt-'))
      try {
        const executable = join(home, harness)
        await writeFile(
          executable,
          '#!/bin/sh\nprintf "%s\\n" "$@" >&2\ncat\n',
          { mode: 0o700 }
        )
        const command = buildDelegatedHarnessCommand(
          { harness, taskId: 'task', briefId: 'brief', access: 'standard' },
          prompt
        )
        command[0] = executable
        const launch = await workerPromptInput(command, harness, home)
        const file = launch[4]!
        const expectedStdin =
          harness === 'agy'
            ? `${JSON.stringify({
                event: 'user',
                message: { role: 'user', content: prompt },
              })}\n`
            : prompt
        expect(launch.join(' ')).not.toContain('PRIVATE BRIEF')
        if (harness === 'agy') {
          expect(launch.slice(6)).toContain('--input-format')
          expect(launch.slice(6)).toContain('stream-json')
        }
        expect(await readFile(file, 'utf8')).toBe(expectedStdin)
        expect((await stat(file)).mode & 0o777).toBe(0o600)
        const result = spawnSync(launch[0]!, launch.slice(1), {
          encoding: 'utf8',
        })
        expect(result.status).toBe(0)
        expect(result.stdout).toBe(expectedStdin)
        expect(result.stderr).not.toContain('PRIVATE BRIEF')
        expect(result.stderr).toBe(launch.slice(6).join('\n') + '\n')
        await expect(stat(file)).rejects.toMatchObject({ code: 'ENOENT' })
      } finally {
        await rm(home, { recursive: true, force: true })
      }
    }
  )

  it('leaves agy prompt as an argument when output format is not stream-json', async () => {
    const home = await mkdtemp(join(tmpdir(), 'worker-prompt-'))
    try {
      const command = ['agy', '--output-format', 'text', '--print', 'hello']
      expect(await workerPromptInput(command, 'agy', home)).toEqual(command)
    } finally {
      await rm(home, { recursive: true, force: true })
    }
  })
})
