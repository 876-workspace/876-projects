import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  DEFAULT_SIGNATURES,
  GUARD_TOOLS,
  HEAVY_KEY_PATTERN,
  loadSignatures,
  matchCommandArgv,
  matchCommandLine,
  matchToolArgs,
  mergeSignatures,
  sanitizeHeavyKey,
  tryLoadSignatures,
  userSignaturesPath,
} from './signatures.js'

const tempDirs: string[] = []

async function makeTempHome(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'eight76-guard-sigs-'))
  tempDirs.push(dir)
  return dir
}

afterEach(async () => {
  await Promise.all(
    tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true }))
  )
})

describe('guard key sanitization and tool roster', () => {
  it('sanitizes package filters and project paths to queue key rules', () => {
    expect(sanitizeHeavyKey('tsc:@876/api')).toBe('tsc:876-api')
    expect(sanitizeHeavyKey('tsc:apps/api')).toBe('tsc:apps-api')
    expect(sanitizeHeavyKey('---///@@')).toBe('heavy')

    const longKey = sanitizeHeavyKey(`vitest:${'a'.repeat(160)}`)
    expect(longKey.length).toBeLessThanOrEqual(120)
    expect(longKey).toMatch(HEAVY_KEY_PATTERN)
  })
})

describe('default signatures across check, test, build, and install', () => {
  const cwd = '/repo/apps-web'

  it('routes memory-intensive commands such as tsgo, pnpm test/build, vitest and next build', () => {
    expect(
      matchToolArgs('tsgo', ['--noEmit', '-p', 'apps/api'], { cwd })
    ).toMatchObject({
      jobClass: 'check',
      key: 'tsgo:apps-api',
    })
    expect(
      matchToolArgs('pnpm', ['exec', 'tsgo', '--noEmit'], { cwd })
    ).toMatchObject({
      jobClass: 'check',
    })
    expect(matchToolArgs('npx', ['tsgo'], { cwd })).toMatchObject({
      jobClass: 'check',
    })
    expect(matchToolArgs('pnpm', ['test'], { cwd })).toMatchObject({
      jobClass: 'test',
      key: 'pnpm-test:apps-web',
    })
    expect(
      matchToolArgs('pnpm', ['--filter', '@876/api', 'run', 'test'], { cwd })
    ).toMatchObject({
      jobClass: 'test',
      key: 'pnpm-test:876-api',
    })
    expect(matchToolArgs('pnpm', ['vitest', 'run'], { cwd })).toMatchObject({
      jobClass: 'test',
    })
    expect(matchToolArgs('pnpm', ['build'], { cwd })).toMatchObject({
      jobClass: 'build',
      key: 'pnpm-build:apps-web',
    })
    expect(matchToolArgs('pnpm', ['next', 'build'], { cwd })).toMatchObject({
      jobClass: 'build',
    })
    expect(matchToolArgs('pnpm', ['install'], { cwd })).toMatchObject({
      jobClass: 'install',
    })
    expect(GUARD_TOOLS).toContain('tsgo')
    expect(matchToolArgs('pnpm', ['dev'], { cwd })).toBeNull()
  })

  it('skips query flags and unrelated commands cleanly', () => {
    expect(matchToolArgs('pnpm', ['--version'], { cwd })).toBeNull()
    expect(matchToolArgs('pnpm', ['ls'], { cwd })).toBeNull()
    expect(matchToolArgs('tsc', ['--version'], { cwd })).toBeNull()
    expect(matchToolArgs('tsc', ['--help'], { cwd })).toBeNull()
    expect(matchToolArgs('vitest', ['list'], { cwd })).toBeNull()
    expect(matchToolArgs('jest', ['--listTests'], { cwd })).toBeNull()
    expect(matchToolArgs('pytest', ['--collect-only'], { cwd })).toBeNull()
  })
})

describe('user signature overrides and raw process argv matching', () => {
  it('merges overrides, disables rows, and throws on corrupt or disallowed user signature files', async () => {
    const home = await makeTempHome()
    await expect(loadSignatures(home)).resolves.toEqual(
      mergeSignatures(DEFAULT_SIGNATURES, [])
    )

    const configDir = join(home, '.876')
    await mkdir(configDir, { recursive: true })
    await writeFile(
      userSignaturesPath(home),
      JSON.stringify([
        { tool: 'tsc', argv: [], class: 'check', key: 'custom-tsc:{cwd}' },
        { tool: 'tsup', argv: [], disabled: true },
        {
          tool: 'bazel',
          argv: ['build'],
          class: 'build',
          key: 'bazel-build:{cwd}',
        },
      ])
    )

    const loaded = await loadSignatures(home)
    expect(
      matchToolArgs('tsc', [], { cwd: '/repo/web', signatures: loaded })
    ).toMatchObject({
      key: 'custom-tsc:web',
    })
    expect(
      matchToolArgs('tsup', [], { cwd: '/repo/web', signatures: loaded })
    ).toBeNull()
    expect(
      matchToolArgs('bazel', ['build', '//...'], {
        cwd: '/repo/web',
        signatures: loaded,
      })
    ).toMatchObject({
      jobClass: 'build',
      key: 'bazel-build:web',
    })

    await writeFile(userSignaturesPath(home), '{broken json')
    await expect(loadSignatures(home)).rejects.toThrow(/Invalid JSON/)
    const fallback = await tryLoadSignatures(home)
    expect(fallback.warning).toMatch(/Invalid JSON/)
    expect(fallback.signatures.length).toBeGreaterThan(0)

    await writeFile(
      userSignaturesPath(home),
      JSON.stringify([
        {
          tool: 'eight76',
          argv: ['deploy'],
          class: 'deploy',
          key: 'deploy:prod',
        },
      ])
    )
    await expect(loadSignatures(home)).rejects.toThrow(
      /check, test, build or install/
    )
  })

  it('matches raw process argv including node/python interpreter wrappers and shell command lines', () => {
    expect(
      matchCommandArgv(
        [
          '/usr/bin/node',
          '/repo/node_modules/typescript/bin/tsc',
          '-p',
          'apps/api',
        ],
        {
          cwd: '/repo',
        }
      )
    ).toMatchObject({ jobClass: 'check', key: 'tsc:apps-api' })

    expect(
      matchCommandArgv(['/usr/bin/python3', '-m', 'pytest', 'tests/'], {
        cwd: '/repo',
      })
    ).toMatchObject({ jobClass: 'test', key: 'pytest:repo' })

    expect(
      matchCommandArgv(['node', '-e', 'console.log(1)'], { cwd: '/repo' })
    ).toBeNull()
    expect(
      matchCommandArgv(['python3', '-c', 'print(1)'], { cwd: '/repo' })
    ).toBeNull()

    expect(
      matchCommandLine('pnpm --filter "@876/api" exec tsc --noEmit', {
        cwd: '/repo',
      })
    ).toMatchObject({ jobClass: 'check', key: 'tsc:876-api' })
  })
})
