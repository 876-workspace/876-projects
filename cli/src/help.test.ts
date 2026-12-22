import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { runCli } from './cli.js'
import type { HostEnvironment } from './env.js'
import { wantsHelp } from './help-flag.js'

const fetchSpy = vi.fn(async () => {
  throw new Error('help must not call the network')
})
let env: HostEnvironment

beforeEach(async () => {
  env = {
    homeDir: await mkdtemp(join(tmpdir(), 'eight76-help-')),
    pathDirs: [],
    platform: 'linux',
    pathSeparator: ':',
  }
  fetchSpy.mockClear()
  vi.stubGlobal('fetch', fetchSpy)
})

afterEach(async () => {
  vi.unstubAllGlobals()
  await rm(env.homeDir, { recursive: true, force: true })
})

async function run(argv: string[]) {
  const lines: string[] = []
  const code = await runCli(argv, env, {
    log: (line) => lines.push(line),
    error: (line) => lines.push(line),
  })
  return { code, lines, text: lines.join('\n') }
}

/** The commands the global help names on its first line. */
async function globalList() {
  const { lines } = await run(['--help'])
  return lines[0]!.match(/^Usage: eight76 <(.+)>$/)![1]!.split('|')
}

/** Subcommands each command dispatches, so a missing usage fails here. */
const SUBCOMMANDS: Record<string, string[]> = {
  hook: ['path-check'],
  mcp: ['discover', 'status', 'doctor', 'sync', 'ensure'],
  daemon: ['run', 'start', 'stop', 'status', 'install', 'uninstall'],
  fleet: ['status', 'board', 'retire', 'drain', 'stop', 'cleanup'],
  heavy: ['queue', 'stats'],
  accounts: [
    'list',
    'add',
    'map',
    'link',
    'claim',
    'disable',
    'enable',
    'detect',
    'set-window',
    'keepalive',
    'import-profiles',
  ],
  keepalive: ['status'],
  run: ['finalize'],
  usage: ['snapshot', 'collect', 'check', 'classify', 'show'],
  t3: ['connect'],
  offline: ['sync'],
  guidance: ['sync', 'check', 'diff', 'import-repo'],
  knowledge: ['sync'],
  software: ['sync'],
  docs: ['list', 'search', 'reference', 'errors', 'coverage', 'check'],
  commits: ['record'],
  plans: ['import', 'list', 'pull', 'export', 'reconcile'],
  release: ['status', 'prepare', 'publish', 'hotfix', 'impact', 'verify'],
  deploy: ['record', 'rollback'],
  routing: ['show', 'set'],
  policy: ['show', 'set'],
  repos: ['add', 'set'],
  projects: ['create'],
  goals: ['list', 'show', 'create', 'update', 'delete'],
  issues: ['list', 'show', 'create', 'update', 'archive', 'restore', 'delete'],
  labels: ['list', 'update', 'delete', 'create'],
  catalog: [
    'search',
    'families',
    'family',
    'developers',
    'sync',
    'models',
    'model',
    'harnesses',
    'harness',
    'runtime-options',
    'attribution',
  ],
  executions: ['show'],
}

describe('command help', () => {
  it('lists every command the CLI dispatches', async () => {
    expect(await globalList()).toEqual(
      expect.arrayContaining(
        'login connect setup doctor hook mcp daemon fleet heavy claim wait watch children live reparent cancel accounts keepalive models recipe delegate run usage resume restart t3 offline guidance knowledge software docs commits plans release deploy check routing policy repos projects goals issues labels catalog executions'.split(
          ' '
        )
      )
    )
  })

  it.each(['--help', '-h'])(
    'answers %s for every command with its own usage first, offline',
    async (flag) => {
      for (const name of await globalList()) {
        const { code, lines } = await run([name, flag])
        expect({ name, code, first: lines[0] }).toEqual({
          name,
          code: 0,
          first: expect.stringMatching(
            new RegExp(`^Usage: eight76 ${name}( |$)`)
          ),
        })
      }
      expect(fetchSpy).not.toHaveBeenCalled()
      expect(await readdir(env.homeDir)).toEqual([])
    }
  )

  it.each(['--help', '-h'])(
    'answers %s for every subcommand with that usage first, offline',
    async (flag) => {
      for (const [name, subs] of Object.entries(SUBCOMMANDS)) {
        for (const sub of subs) {
          const { code, lines } = await run([name, sub, flag])
          expect({ name, sub, code, first: lines[0] }).toEqual({
            name,
            sub,
            code: 0,
            first: expect.stringMatching(
              new RegExp(
                `^Usage: eight76 ${name} \\[?([a-z0-9-]+\\|)*${sub}([| \\]]|$)`
              )
            ),
          })
        }
      }
      expect(fetchSpy).not.toHaveBeenCalled()
      expect(await readdir(env.homeDir)).toEqual([])
    }
  )

  it('shows delegate its own usage, not the recipe one', async () => {
    const { lines } = await run(['delegate', 'codex', '--task', 'x', '--help'])
    expect(lines[0]).toMatch(/^Usage: eight76 delegate \[<harness>\]/)
  })

  it('leaves a --help after -- to the command being run', () => {
    expect(wantsHelp(['heavy', '--', 'vitest', '--help'])).toBe(false)
    expect(wantsHelp(['run', '--name', 'x', '--', '-h'])).toBe(false)
    expect(wantsHelp(['heavy', '--help'])).toBe(true)
  })

  it('reports an unknown command as a usage error', async () => {
    const { code, text } = await run(['nonsense', '--help'])
    expect(code).toBe(2)
    expect(text).toContain('Usage: eight76 <login|')
  })
})
