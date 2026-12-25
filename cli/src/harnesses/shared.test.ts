import { chmod, mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { hostEnvironmentFromProcess } from '../env.js'
import { findBinary } from './shared.js'

it('resolves Windows harness binaries in PATH and PATHEXT order', async () => {
  const homeDir = await mkdtemp(join(tmpdir(), '876-win-binary-'))
  try {
    const dirs = [join(homeDir, 'first'), join(homeDir, 'second')]
    for (const dir of dirs) await mkdir(dir)
    const batch = join(dirs[0]!, 'alias.bat')
    const cmd = join(dirs[0]!, 'alias.cmd')
    const exe = join(dirs[1]!, 'harness.exe')
    for (const file of [batch, cmd, exe]) {
      await writeFile(file, '')
      await chmod(file, 0o755)
    }

    const env = hostEnvironmentFromProcess(
      {
        USERPROFILE: homeDir,
        Path: dirs.join(';'),
        PATHEXT: '.EXE;.BAT;.CMD',
      },
      'win32'
    )

    expect(await findBinary(env, ['harness', 'alias'])).toBe(batch)
    expect(await findBinary({ ...env, pathExt: '.CMD;.BAT' }, ['alias'])).toBe(
      cmd
    )
    expect(await findBinary(env, ['harness'])).toBe(exe)
    expect(await findBinary(env, ['missing'])).toBeNull()
  } finally {
    await rm(homeDir, { recursive: true, force: true })
  }
})

it('takes cursor-agent from any PATH directory before an agent that is Grok', async () => {
  const homeDir = await mkdtemp(join(tmpdir(), '876-cursor-binary-'))
  try {
    const first = join(homeDir, 'first')
    const grokBin = join(homeDir, '.grok', 'bin')
    const later = join(homeDir, 'later')
    await mkdir(grokBin, { recursive: true })
    await mkdir(first)
    await mkdir(later)
    const grokAgent = join(grokBin, 'agent')
    const agentLink = join(first, 'agent')
    const cursor = join(later, 'cursor-agent')
    const plain = join(later, 'agent')
    await writeFile(grokAgent, '')
    await writeFile(cursor, '')
    await chmod(grokAgent, 0o755)
    await chmod(cursor, 0o755)
    await symlink(grokAgent, agentLink)
    const env = hostEnvironmentFromProcess(
      { HOME: homeDir, PATH: [first, later].join(':') },
      'linux'
    )

    expect(await findBinary(env, ['cursor-agent', 'agent'])).toBe(cursor)
    await rm(cursor)
    expect(await findBinary(env, ['cursor-agent', 'agent'])).toBeNull()
    await writeFile(plain, '')
    await chmod(plain, 0o755)
    expect(await findBinary(env, ['cursor-agent', 'agent'])).toBe(plain)
  } finally {
    await rm(homeDir, { recursive: true, force: true })
  }
})
