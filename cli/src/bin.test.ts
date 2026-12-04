import { readFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it, vi } from 'vitest'

const loaded = vi.hoisted(() => ({
  cli: vi.fn(),
  runCli: vi.fn(async () => 0),
  commandHeavy: vi.fn(async () => 75),
}))

vi.mock('./build-currency.js', () => ({ staleCliBuildWarning: () => null }))
vi.mock('./cli.js', () => {
  loaded.cli()
  return { runCli: loaded.runCli }
})
vi.mock('./heavy.js', () => ({ commandHeavy: loaded.commandHeavy }))

const originalArgv = process.argv
const originalExitCode = process.exitCode

async function runBin(...args: string[]) {
  process.argv = ['node', '/somewhere/eight76', ...args]
  vi.resetModules()
  await import('./bin.js')
}

afterEach(() => {
  process.argv = originalArgv
  process.exitCode = originalExitCode
  vi.clearAllMocks()
})

describe('eight76 entry', () => {
  it('runs a heavy job without loading the whole CLI', async () => {
    await runBin('heavy', '--class', 'test', '--', 'pnpm', 'test')
    await vi.waitFor(() => expect(process.exitCode).toBe(75))
    expect(loaded.commandHeavy).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      ['--class', 'test', '--', 'pnpm', 'test']
    )
    expect(loaded.cli).not.toHaveBeenCalled()
  })

  it('hands every other command to the CLI', async () => {
    await runBin('doctor', '--json')
    await vi.waitFor(() =>
      expect(loaded.runCli).toHaveBeenCalledWith(
        ['doctor', '--json'],
        expect.anything(),
        expect.anything()
      )
    )
    expect(loaded.commandHeavy).not.toHaveBeenCalled()
  })
})

/** Local modules `entry` loads before it runs anything: static value imports, transitively. */
function staticImports(entry: string): string[] {
  const root = dirname(fileURLToPath(import.meta.url))
  const seen = new Set<string>()
  const walk = (file: string) => {
    if (seen.has(file)) return
    seen.add(file)
    const source = readFileSync(file, 'utf8')
    for (const match of source.matchAll(
      /^(?:import|export)\s+(?!type\b)[^'"]*?from\s+'(\.[^']+)\.js'/gm
    ))
      walk(join(dirname(file), `${match[1]}.ts`))
  }
  walk(join(root, entry))
  return [...seen].map((file) => relative(root, file))
}

describe('waiting heavy job', () => {
  it('loads neither the API client nor the queue before it is admitted', () => {
    const loadedFiles = staticImports('heavy.ts')
    expect(loadedFiles).toContain('daemon/proc-stat.ts')
    for (const heavyModule of [
      'cli.ts',
      'heavy-stats.ts',
      'daemon/api.ts',
      'daemon/machine.ts',
      'daemon/operation-lock.ts',
      'daemon/processes.ts',
      'daemon/proc-scan.ts',
      'daemon/queue.ts',
      'daemon/remote-job.ts',
    ])
      expect(loadedFiles).not.toContain(heavyModule)
  })
})
