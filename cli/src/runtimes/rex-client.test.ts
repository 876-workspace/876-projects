import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { RexClient, RexServerRestarted, parseRexEvent, type RexEvent } from './rex-client.js'

const fixtures = fileURLToPath(new URL('./__fixtures__/rex/', import.meta.url))
const fixture = (name: string) => readFile(join(fixtures, name), 'utf8')
let dir: string
afterEach(async () => {
  if (dir) await rm(dir, { recursive: true, force: true })
})

async function executable(body: string, timeout = 5000) {
  dir = await mkdtemp(join(tmpdir(), 'rex-client-'))
  const binary = join(dir, 'rex')
  await writeFile(binary, '#!/usr/bin/env node\n' + body, { mode: 0o700 })
  return new RexClient(binary, timeout)
}

describe('Rex CLI client', () => {
  it('uses argument arrays and parses the captured CLI responses', async () => {
    const client = await executable(`
      const fs = require('node:fs')
      const args = process.argv.slice(2)
      fs.appendFileSync(__dirname + '/args', JSON.stringify(args) + '\\n')
      const command = args.slice(3).join(' ')
      const name = command.startsWith('version') ? 'version.json'
        : command.startsWith('list') ? 'list.json'
        : command.startsWith('block list') ? 'blocks.json'
        : command.startsWith('block inspect') ? 'inspect.json'
        : command.startsWith('block call') ? 'process.json' : null
      if (name) process.stdout.write(fs.readFileSync(${JSON.stringify(fixtures)} + name))
    `)
    const version = await client.version()
    expect(version).toEqual({ rex_version: '1.0.1', api_revision: 31 })
    expect(await client.list()).toHaveLength(4)
    const raw = JSON.parse(await fixture('inspect.json'))
    const ref = raw.block.block_id
    expect((await client.inspect(ref)).block_id).toBe(ref)
    expect((await client.process(ref)).child?.pid).toBeGreaterThan(0)
    await client.close(ref)
    const args = (await readFile(join(dir, 'args'), 'utf8'))
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line))
    expect(args.map((args) => args.slice(3))).toEqual([
      ['version', '--json'],
      ['list', '--json'],
      [
        'block',
        'list',
        '-s',
        JSON.parse(await fixture('list.json')).sessions[0].session_id,
        '--json',
      ],
      ['block', 'inspect', ref, '--json'],
      ['block', 'call', '-b', ref, 'process'],
      ['block', 'close', ref],
    ])
    await expect(client.inspect('$(touch bad)')).rejects.toThrow()
  })

  it('rejects malformed command JSON and times out hung commands', async () => {
    const client = await executable(
      'console.log(JSON.stringify({rex_version: 1}))'
    )
    await expect(client.version()).rejects.toThrow()
    await writeFile(
      join(dir, 'rex'),
      '#!/usr/bin/env node\nsetInterval(() => {}, 1000)',
      { mode: 0o700 }
    )
    const bounded = new RexClient(join(dir, 'rex'), 100)
    await expect(bounded.list()).rejects.toThrow()
  })

  it('ignores unknown events and extra fields and recognizes real exit and status events', async () => {
    const lines = (await fixture('events.jsonl')).trim().split('\n')
    const events = lines.map(parseRexEvent)
    expect(
      events
        .filter((event) => event?.type === 'exit')
        .map((event) => event?.type === 'exit' && event.exit.exit_code)
    ).toEqual([0, -1, 3])
    expect(events).toContainEqual(
      expect.objectContaining({
        type: 'status',
        status: { state: 'working', progress: 40, id: 'build', app: 'cargo' },
      })
    )
    expect(
      parseRexEvent('{"type":"future_event","payload":{}}')
    ).toBeUndefined()
    expect(parseRexEvent('bad json')).toBeUndefined()
  })

  it('streams captured events, then recognizes a server restart', async () => {
    const client = await executable(`
      const fs = require('node:fs')
      process.stdout.write(fs.readFileSync(${JSON.stringify(join(fixtures, 'events.jsonl'))}))
      process.stderr.write(fs.readFileSync(${JSON.stringify(join(fixtures, 'server-restart.stderr'))}))
      process.exitCode = 1
    `)
    const received: RexEvent[] = []
    const consume = async () => {
      for await (const event of client.events(new AbortController().signal))
        received.push(event)
    }
    await expect(consume()).rejects.toBeInstanceOf(RexServerRestarted)
    expect(received).toContainEqual(
      expect.objectContaining({
        type: 'exit',
        exit: { exit_code: -1, error: 'signal: killed' },
      })
    )
  })
})
