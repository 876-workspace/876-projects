import { spawnSync } from 'node:child_process'
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { identifySession } from '../daemon/resume.js'
import { envFileDir } from '../runtimes/env-files.js'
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
        expect(launch.join(' ')).not.toContain('PRIVATE BRIEF')
        expect(await readFile(file, 'utf8')).toBe(prompt)
        expect((await stat(file)).mode & 0o777).toBe(0o600)
        const result = spawnSync(launch[0]!, launch.slice(1), {
          encoding: 'utf8',
        })
        expect(result.status).toBe(0)
        expect(result.stdout).toBe(prompt)
        expect(result.stderr).not.toContain('PRIVATE BRIEF')
        expect(result.stderr).toBe(launch.slice(6).join('\n') + '\n')
        await expect(stat(file)).rejects.toMatchObject({ code: 'ENOENT' })
      } finally {
        await rm(home, { recursive: true, force: true })
      }
    }
  )
})

describe('wrapped worker commands', () => {
  it('gives agy neither a print flag nor an empty prompt, which it refuses', async () => {
    const home = await mkdtemp(join(tmpdir(), 'worker-prompt-'))
    try {
      const command = buildDelegatedHarnessCommand(
        { harness: 'agy', taskId: 'task', briefId: 'brief', access: 'standard' },
        prompt
      )
      const launch = await workerPromptInput(command, 'agy', home)
      expect(launch.slice(5)).toEqual(command.slice(0, -2))
      expect(launch).not.toContain('')
      expect(launch.some((arg) => /^(-p|--print|--prompt)$/.test(arg))).toBe(false)
    } finally {
      await rm(home, { recursive: true, force: true })
    }
  })

  it('keeps the prompt out of the directory the credential sweep empties', async () => {
    const home = await mkdtemp(join(tmpdir(), 'worker-prompt-'))
    try {
      // A queued worker can wait longer than a credential file is kept.
      const launch = await workerPromptInput(['claude', prompt], 'claude', home)
      expect(launch.find((arg) => arg.endsWith('.txt'))).not.toContain(
        envFileDir(home)
      )
    } finally {
      await rm(home, { recursive: true, force: true })
    }
  })

  it('still names the harness, not the shell that feeds it the prompt', async () => {
    const home = await mkdtemp(join(tmpdir(), 'worker-prompt-'))
    try {
      const command = await workerPromptInput(
        ['/usr/bin/claude', '--session-id', 'conversation', prompt],
        'claude',
        home
      )
      expect(identifySession({ nativeRef: null, launch: { command } })).toEqual(
        { harness: 'claude', nativeSessionId: 'conversation' }
      )
    } finally {
      await rm(home, { recursive: true, force: true })
    }
  })
})
