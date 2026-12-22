import { spawnSync } from 'node:child_process'
import { mkdtemp, mkdir, readFile, rm, stat, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { RexClient } from './rex-client.js'
import { sweepEnvFiles } from './env-files.js'
import { RexLaunchError, runInRex, wrapper } from './rex-runner.js'
import { workerPromptInput } from '../harnesses/worker-prompt-input.js'

const blockRef = 'block:01a2908d-0c5a-72ec-9c52-2c8ae896aaa6'
let dir: string
afterEach(async () => {
  vi.unstubAllEnvs()
  if (dir) await rm(dir, { recursive: true, force: true })
})

async function fakeRex() {
  dir = await mkdtemp(join(tmpdir(), 'rex-runner-test-'))
  vi.stubEnv('HOME', join(dir, 'remote-home'))
  const binary = join(dir, 'rex')
  await writeFile(
    binary,
    `#!/usr/bin/env node
const fs = require('node:fs')
const cp = require('node:child_process')
const args = process.argv.slice(2)
const has = (name) => fs.existsSync(__dirname + '/' + name)
const expand = (path) => path.replace(/^~/, process.env.HOME)
fs.appendFileSync(__dirname + '/args', JSON.stringify(args) + '\\n')
const command = args[3] === '-S' ? args.slice(5) : args.slice(3)
switch (command[0]) {
  case 'version': console.log(JSON.stringify({rex_version: '1.0.1', api_revision: has('unsupported') ? 1 : 31})); break
  case 'whoami': console.log(JSON.stringify({rex_version: '1.0.1', api_revision: 31, instance_id: 'server'})); break
  case 'list': console.log(JSON.stringify({sessions: has('listed') ? [{session_id: 'session:123'}] : []})); break
  case 'new': console.log(JSON.stringify({session_id: 'session:123'})); break
  case 'wait':
    if (has('waitfail')) { process.exitCode = 1; break }
    console.log(JSON.stringify({exit_code: 2})); process.exitCode = 2; break
  case 'cp': {
    const target = expand(command[2].slice(1))
    fs.mkdirSync(require('node:path').dirname(target), {recursive: true})
    fs.copyFileSync(command[1], target)
    break
  }
  case 'run': {
    const child = command.slice(command.indexOf('--') + 1)
    if (command.includes('--wait')) {
      if (!command.includes('--invalid')) console.log(JSON.stringify({block_ids: ['${blockRef}']}))
      // Only the exit-code test (--json/--invalid) simulates a child that exits 2.
      process.exitCode = command.includes('--json') || command.includes('--invalid') ? 2 : 0
      break
    }
    if (has('runfail')) { process.stderr.write('timed out'); process.exitCode = 1; break }
    const file = expand(child[4])
    fs.writeFileSync(__dirname + '/mode', String(fs.statSync(file).mode & 0o777))
    const result = cp.spawnSync(child[0], child.slice(1).map((value, index) => index === 3 ? value : value), {encoding:'utf8'})
    fs.writeFileSync(__dirname + '/worker', result.stdout)
    if (result.status !== 0) throw new Error('test worker failed')
    console.log(JSON.stringify({block_ids: ['${blockRef}']}))
    break
  }
  case 'block':
    if (command[1] === 'list') console.log(JSON.stringify({blocks: has('listed') ? [{block_id: '${blockRef}', label: fs.readFileSync(__dirname + '/listed', 'utf8'), creator_name: 'test'}] : []}))
    else console.log(JSON.stringify({last_exit: null, child: {pid: 123}}))
    break
}
`,
    { mode: 0o700 }
  )
  return new RexClient(binary)
}

describe('Rex runner', () => {
  it.each([undefined, 'powerhouse'])(
    'launches via Rex with a private environment file (%s)',
    async (machine) => {
      const client = await fakeRex()
      const secret = "secret with 'quotes' and\nnewlines"
      const result = await runInRex(
        {
          executionId: 'agex_example',
          label: 'ignored-display-label',
          cwd: dir,
          command: ['sh', '-c', 'printf %s "$DELEGATION_TOKEN"'],
          env: { DELEGATION_TOKEN: secret },
          after: ['block:123', 'block:456'],
          machine,
          homeDir: dir,
        },
        client
      )
      expect(result).toEqual({ blockRef, pid: 123 })
      const log = await readFile(join(dir, 'args'), 'utf8')
      const args = log
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line) as string[])
      const commands = args.map((item) => item.slice(machine ? 5 : 3))
      expect(commands.map((item) => item[0])).toEqual([
        'version',
        'whoami',
        'list',
        'new',
        'wait',
        'wait',
        ...(machine ? ['run', 'cp'] : []),
        'run',
        'block',
      ])
      if (machine)
        expect(
          args.every((item) => item[3] === '-S' && item[4] === machine)
        ).toBe(true)
      const run = commands.filter((item) => item[0] === 'run').at(-1)!
      expect(run).toContain('--keep-open')
      expect(run).toContain('ignored-display-label')
      expect(log).not.toContain('secret with')
      expect(await readFile(join(dir, 'mode'), 'utf8')).toBe('384')
      expect(await readFile(join(dir, 'worker'), 'utf8')).toBe(secret)
      const envFile = run[run.indexOf('--') + 5]!
      if (machine) {
        expect(envFile).toMatch(/^~\/\.876\/run\/env\/eight76-.*\.env$/)
        const copied = envFile.replace(/^~/, join(dir, 'remote-home'))
        await expect(readFile(copied, 'utf8')).rejects.toMatchObject({ code: 'ENOENT' })
      } else {
        expect(envFile.startsWith(join(dir, '.876', 'run', 'env') + '/')).toBe(true)
        await expect(readFile(envFile, 'utf8')).rejects.toMatchObject({ code: 'ENOENT' })
      }
      expect((await stat(join(dir, '.876', 'run', 'env'))).mode & 0o777).toBe(0o700)
    }
  )

  it('distinguishes child exit 2 from a Rex command-line failure', async () => {
    const client = await fakeRex()
    await expect(client.run(['--wait', '--json'])).resolves.toBe(blockRef)
    await expect(client.run(['--wait', '--invalid'])).rejects.toThrow()
  })

  it('passes an explicit attempt label to the Rex block', async () => {
    const client = await fakeRex()
    await runInRex(
      {
        executionId: 'agex_example',
        label: 'agex_example#2',
        cwd: dir,
        command: ['sh', '-c', 'true'],
        env: {},
        homeDir: dir,
      },
      client
    )
    const log = await readFile(join(dir, 'args'), 'utf8')
    const run = log
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line) as string[])
      .map((args) => args.slice(args.indexOf('--autostart=false') === 0 ? 3 : 0))
      .find((args) => args[0] === 'run')!
    expect(run).toBeDefined()
    expect(run).toContain('agex_example#2')
  })

  describe('environment file wrapper', () => {
    const source = async (body: string, file = 'worker.env') => {
      dir = await mkdtemp(join(tmpdir(), 'rex-wrapper-test-'))
      const path = join(dir, file)
      await writeFile(path, body)
      return path
    }
    const run = (path: string, env?: Record<string, string>) =>
      spawnSync('sh', ['-c', wrapper, '_', path, 'sh', '-c', 'printf %s "$A"'], {
        encoding: 'utf8',
        env: { ...process.env, ...env },
      })

    it('exports the file, removes it and runs the command', async () => {
      const path = await source("A='value'\n")
      const result = run(path)
      expect(result.status).toBe(0)
      expect(result.stdout).toBe('value')
      await expect(stat(path)).rejects.toMatchObject({ code: 'ENOENT' })
    })

    it('removes the file and exits 1 when sourcing fails', async () => {
      const path = await source('return 7\n')
      const result = run(path)
      expect(result.status).toBe(1)
      expect(result.stdout).toBe('')
      await expect(stat(path)).rejects.toMatchObject({ code: 'ENOENT' })
    })

    it('removes a file with a syntax error and does not run the command', async () => {
      const path = await source('if then\n')
      const result = run(path)
      expect(result.status).not.toBe(0)
      expect(result.stdout).toBe('')
      await expect(stat(path)).rejects.toMatchObject({ code: 'ENOENT' })
    })

    it('expands a leading ~/ to the home directory of the machine running it', async () => {
      const path = await source("A='home'\n", 'tilde.env')
      const result = run('~/tilde.env', { HOME: dir })
      expect(result.stdout).toBe('home')
      await expect(stat(path)).rejects.toMatchObject({ code: 'ENOENT' })
    })
  })

  describe('private environment directory', () => {
    it('sweeps only files older than the limit', async () => {
      dir = await mkdtemp(join(tmpdir(), 'rex-sweep-test-'))
      const old = join(dir, 'old.env')
      const fresh = join(dir, 'fresh.env')
      await writeFile(old, 'A=1')
      await writeFile(fresh, 'A=1')
      const now = Date.now()
      await utimes(old, new Date(now - 7 * 3_600_000), new Date(now - 7 * 3_600_000))
      await sweepEnvFiles(dir, now, 6 * 3_600_000)
      await expect(stat(old)).rejects.toMatchObject({ code: 'ENOENT' })
      await expect(stat(fresh)).resolves.toBeDefined()
      await expect(sweepEnvFiles(join(dir, 'missing'))).resolves.toBeUndefined()
    })

    it('sweeps abandoned files when a launch starts', async () => {
      const client = await fakeRex()
      const envDir = join(dir, '.876', 'run', 'env')
      await mkdir(envDir, { recursive: true })
      const abandoned = join(envDir, 'eight76-abandoned.env')
      await writeFile(abandoned, "TOKEN='x'")
      const past = new Date(Date.now() - 7 * 3_600_000)
      await utimes(abandoned, past, past)
      await runInRex(
        { executionId: 'agex_example', label: 'agex_example', cwd: dir, command: ['true'], env: {}, homeDir: dir },
        client
      )
      await expect(stat(abandoned)).rejects.toMatchObject({ code: 'ENOENT' })
    })
  })

  describe('launch failures', () => {
    const launch = (overrides: Partial<Parameters<typeof runInRex>[0]> = {}) => ({
      executionId: 'agex_example',
      label: 'agex_example',
      cwd: dir,
      command: ['sh', '-c', 'true'],
      env: { A: '1' },
      homeDir: dir,
      ...overrides,
    })
    const envFiles = async () => {
      try {
        return await (await import('node:fs/promises')).readdir(join(dir, '.876', 'run', 'env'))
      } catch {
        return []
      }
    }

    it('removes the worker prompt file when the block is never created', async () => {
      dir = await mkdtemp(join(tmpdir(), 'rex-prompt-test-'))
      const command = await workerPromptInput(['claude', 'the Brief'], 'claude', dir)
      const promptFile = command.find((arg) => arg.endsWith('.txt'))!
      await runInRex(
        launch({ command }),
        new RexClient(join(dir, 'no-such-rex'))
      ).catch(() => undefined)
      await expect(stat(promptFile)).rejects.toMatchObject({ code: 'ENOENT' })
    })

    it('reports a missing Rex binary as rex-unavailable', async () => {
      dir = await mkdtemp(join(tmpdir(), 'rex-missing-test-'))
      const error = await runInRex(launch(), new RexClient(join(dir, 'no-such-rex'))).catch((e) => e)
      expect(error).toBeInstanceOf(RexLaunchError)
      expect(error).toMatchObject({ kind: 'rex-unavailable' })
      expect(error.hint).toContain('rex server run')
      expect(error.hint).toContain('eight76 doctor')
      expect(error.hint).not.toContain('--runtime none')
      expect(error.message).not.toContain('eight76 doctor')
    })

    it('reports an unsupported Rex as rex-incompatible without the fallback hint', async () => {
      const client = await fakeRex()
      await writeFile(join(dir, 'unsupported'), '')
      const error = await runInRex(launch(), client).catch((e) => e)
      expect(error).toMatchObject({ kind: 'rex-incompatible', message: 'Rex 1.0.1 (API revision 1) is not supported; this CLI supports Rex 1.0.x with API revision 31.' })
      expect(error.hint).toBe(error.message)
    })

    it('reports a bad environment entry as environment-invalid', async () => {
      const client = await fakeRex()
      const error = await runInRex(launch({ env: { 'bad-key': '1' } }), client).catch((e) => e)
      expect(error).toMatchObject({ kind: 'environment-invalid', message: 'Invalid Rex environment entry' })
      expect(await envFiles()).toEqual([])
    })

    it('reports a failed dependency wait as dependency-failed', async () => {
      const client = await fakeRex()
      await writeFile(join(dir, 'waitfail'), '')
      const error = await runInRex(launch({ after: ['block:123'] }), client).catch((e) => e)
      expect(error).toMatchObject({ kind: 'dependency-failed' })
    })

    it('treats a failed run as created when Rex lists a block with the label', async () => {
      const client = await fakeRex()
      await writeFile(join(dir, 'runfail'), '')
      await writeFile(join(dir, 'listed'), 'agex_example')
      const result = await runInRex(launch(), client)
      expect(result).toEqual({ blockRef, pid: 123 })
      // The block's wrapper owns the file; the runner must not delete it.
      expect(await envFiles()).toHaveLength(1)
    })

    it('rejects a failed run with no listed block and removes the file', async () => {
      const client = await fakeRex()
      await writeFile(join(dir, 'runfail'), '')
      const error = await runInRex(launch(), client).catch((e) => e)
      expect(error).toBeInstanceOf(RexLaunchError)
      expect(error).toMatchObject({ kind: 'rex-launch-rejected' })
      expect(await envFiles()).toEqual([])
    })

    it('does not adopt a block that has another label', async () => {
      const client = await fakeRex()
      await writeFile(join(dir, 'runfail'), '')
      await writeFile(join(dir, 'listed'), 'someone-else')
      const error = await runInRex(launch(), client).catch((e) => e)
      expect(error).toMatchObject({ kind: 'rex-launch-rejected' })
    })
  })
})
