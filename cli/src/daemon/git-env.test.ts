import { execFile as nodeExecFile } from 'node:child_process'
import { chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { afterEach, describe, expect, it } from 'vitest'

import { nonInteractiveGitEnv, nonInteractiveSshCommand } from './git-env.js'

const execFile = promisify(nodeExecFile)
const tempDirs: string[] = []

afterEach(async () => {
  await Promise.all(
    tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true }))
  )
})

describe('non-interactive git/SSH environment', () => {
  it('configures BatchMode=yes, ConnectTimeout, and prompt suppression by default', () => {
    const env = nonInteractiveGitEnv({ PATH: '/usr/bin' })
    expect(env.GIT_TERMINAL_PROMPT).toBe('0')
    expect(env.SSH_ASKPASS_REQUIRE).toBe('never')
    expect(env.GIT_ASKPASS).toBe('')
    expect(env.GIT_SSH_COMMAND).toBe(
      'ssh -o BatchMode=yes -o ConnectTimeout=15'
    )
  })

  it('preserves caller GIT_SSH_COMMAND while ensuring BatchMode=yes is present once', () => {
    expect(nonInteractiveSshCommand('ssh -i /keys/deploy')).toBe(
      'ssh -i /keys/deploy -o BatchMode=yes'
    )
    expect(
      nonInteractiveSshCommand('ssh -i /keys/deploy -o BatchMode=yes')
    ).toBe('ssh -i /keys/deploy -o BatchMode=yes')
  })

  it('passes -o BatchMode=yes and fails fast on SSH git remotes instead of prompting', async () => {
    const dir = await mkdtemp(join(tmpdir(), '876-git-ssh-'))
    tempDirs.push(dir)
    const repo = join(dir, 'repo')
    const fakeSsh = join(dir, 'fake-ssh.sh')
    const argsFile = join(dir, 'ssh-args.txt')

    await writeFile(
      fakeSsh,
      `#!/bin/sh\nprintf '%s\\n' "$@" > "${argsFile}"\necho "Permission denied (publickey)." >&2\nexit 255\n`
    )
    await chmod(fakeSsh, 0o755)

    await execFile('git', ['init', '-b', 'main', repo])
    await execFile(
      'git',
      ['remote', 'add', 'origin', 'git@example.invalid:org/repo.git'],
      { cwd: repo }
    )

    const env = nonInteractiveGitEnv({
      ...process.env,
      GIT_SSH_COMMAND: fakeSsh,
    })
    await expect(
      execFile('git', ['fetch', 'origin'], { cwd: repo, env, timeout: 5_000 })
    ).rejects.toThrow()

    const capturedArgs = (await readFile(argsFile, 'utf8'))
      .trim()
      .split('\n')
    expect(capturedArgs).toContain('-o')
    expect(capturedArgs).toContain('BatchMode=yes')
  })
})
