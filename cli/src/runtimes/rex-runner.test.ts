import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { RexClient } from './rex-client.js'
import { runInRex } from './rex-runner.js'

const blockRef = 'block:01a2908d-0c5a-72ec-9c52-2c8ae896aaa6'
let dir: string
afterEach(async () => {
  if (dir) await rm(dir, { recursive: true, force: true })
})

async function fakeRex() {
  dir = await mkdtemp(join(tmpdir(), 'rex-runner-test-'))
  const binary = join(dir, 'rex')
  await writeFile(
    binary,
    `#!/usr/bin/env node
const fs = require('node:fs')
const cp = require('node:child_process')
const args = process.argv.slice(2)
fs.appendFileSync(__dirname + '/args', JSON.stringify(args) + '\\n')
const command = args[3] === '-S' ? args.slice(5) : args.slice(3)
switch (command[0]) {
  case 'version': console.log(JSON.stringify({rex_version: '1.0.1', api_revision: 31})); break
  case 'whoami': console.log(JSON.stringify({rex_version: '1.0.1', api_revision: 31, instance_id: 'server'})); break
  case 'list': console.log(JSON.stringify({sessions: []})); break
  case 'new': console.log(JSON.stringify({session_id: 'session:123'})); break
  case 'wait': console.log(JSON.stringify({exit_code: 2})); process.exitCode = 2; break
  case 'cp': if (command[1] !== command[2].slice(1)) fs.copyFileSync(command[1], command[2].slice(1)); break
  case 'run': {
    const child = command.slice(command.indexOf('--') + 1)
    if (command.includes('--wait')) {
      if (!command.includes('--invalid')) console.log(JSON.stringify({block_ids: ['${blockRef}']}))
      process.exitCode = 2
      break
    }
    const file = child[4]
    fs.writeFileSync(__dirname + '/mode', String(fs.statSync(file).mode & 0o777))
    const result = cp.spawnSync(child[0], child.slice(1), {encoding:'utf8'})
    fs.writeFileSync(__dirname + '/worker', result.stdout)
    if (result.status !== 0) throw new Error('test worker failed')
    console.log(JSON.stringify({block_ids: ['${blockRef}']}))
    break
  }
  case 'block': console.log(JSON.stringify({last_exit: null, child: {pid: 123}})); break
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
        ...(machine ? ['cp'] : []),
        'run',
        'block',
      ])
      if (machine)
        expect(
          args.every((item) => item[3] === '-S' && item[4] === machine)
        ).toBe(true)
      const run = commands.find((item) => item[0] === 'run')!
      expect(run).toContain('--keep-open')
      expect(run).toContain('ignored-display-label')
      expect(log).not.toContain('secret with')
      expect(await readFile(join(dir, 'mode'), 'utf8')).toBe('384')
      expect(await readFile(join(dir, 'worker'), 'utf8')).toBe(secret)
      await expect(
        readFile(run[run.indexOf('--') + 5], 'utf8')
      ).rejects.toMatchObject({ code: 'ENOENT' })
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
})
