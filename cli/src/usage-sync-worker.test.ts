import { execFile } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

const WORKER = fileURLToPath(
  new URL('../scripts/usage-sync-worker.mjs', import.meta.url)
)

describe('the usage sync worker', () => {
  let dir: string

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), '876-usage-sync-'))
  })
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true })
  })

  /** Runs the worker against a stand-in CLI that records how it was called. */
  async function run(
    printed: string,
    { exit = 0, args = [] as string[], timeoutMs = '' } = {}
  ) {
    const cli = join(dir, 'cli.mjs')
    await writeFile(
      cli,
      `import { writeFileSync } from 'node:fs'
writeFileSync(${JSON.stringify(join(dir, 'argv'))}, process.argv.slice(2).join(' '))
${printed === 'hang' ? 'setInterval(() => {}, 1000)' : `process.stdout.write(${JSON.stringify(printed)}); process.exitCode = ${exit}`}
`
    )
    const result = await new Promise<{ code: number; line: string }>(
      (resolve) =>
        execFile(
          process.execPath,
          [WORKER, ...args],
          {
            env: {
              PATH: process.env.PATH,
              EIGHT76_CLI: cli,
              ...(timeoutMs ? { USAGE_SYNC_TIMEOUT_MS: timeoutMs } : {}),
            },
          },
          (error, stdout) =>
            resolve({
              code: error ? Number(error.code) : 0,
              line: stdout.trim(),
            })
        )
    )
    return {
      ...result,
      argv: await readFile(join(dir, 'argv'), 'utf8').catch(() => ''),
    }
  }

  const report = (
    accounts: { account: string; status: string; error?: string }[],
    error: string | null = null
  ) => JSON.stringify({ accounts, error, warning: null })

  it('collects through the supported command and counts the results', async () => {
    const result = await run(
      report([
        { account: 'claude', status: 'read' },
        { account: 'codex', status: 'read' },
        { account: 'opencode', status: 'skipped', error: 'No usage.' },
      ])
    )

    expect(result).toEqual({
      code: 0,
      line: 'ok=2 bad=0',
      argv: 'usage collect --json',
    })
  })

  it('names each account that failed and asks for one account', async () => {
    const result = await run(
      report([{ account: 'claude', status: 'failed', error: 'Signed out.' }]),
      { exit: 1, args: ['claude'] }
    )

    expect(result).toEqual({
      code: 1,
      line: 'ok=0 bad=1 claude=ERRSignedout.',
      argv: 'usage collect --json --account claude',
    })
  })

  it('says why nothing was read', async () => {
    expect(
      (await run(report([], 'No account is installed.'), { exit: 1 })).line
    ).toBe('ok=0 bad=0 ERR(No account is installed.)')
    expect((await run('not json', { exit: 1 })).line).toBe(
      'ok=0 bad=0 ERR(unreadable output: not json)'
    )
  })

  it('stops a collection that overruns', async () => {
    const result = await run('hang', { timeoutMs: '500' })

    expect(result).toMatchObject({
      code: 1,
      line: 'ok=0 bad=0 ERR(timed out)',
    })
  })
})
