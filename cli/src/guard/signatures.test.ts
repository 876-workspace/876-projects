import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  DEFAULT_SIGNATURES,
  GUARD_TOOLS,
  HEAVY_KEY_PATTERN,
  guardTools,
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
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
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

  it('includes every seeded heavy tool in GUARD_TOOLS and guardTools()', () => {
    for (const expected of [
      'pnpm',
      'npx',
      'turbo',
      'tsc',
      'cargo',
      'make',
      'go',
      'pytest',
      'mypy',
      'docker',
      'gradle',
      'mvn',
      'npm',
      'pip',
      'pip3',
      'uv',
      'poetry',
      'vitest',
      'jest',
      'playwright',
      'pyright',
      'vue-tsc',
      'eslint',
      'vite',
      'next',
      'tsup',
      'webpack',
      'cmake',
      'ninja',
      'gcc',
      'g++',
      'clang',
    ]) {
      expect(GUARD_TOOLS).toContain(expected)
      expect(guardTools()).toContain(expected)
    }
  })
})

describe('default signatures across check, test, build, and install', () => {
  const cwd = '/repo/apps-web'

  it('matches all check signatures', () => {
    expect(matchToolArgs('tsc', ['-p', 'apps/api'], { cwd })).toMatchObject({
      jobClass: 'check',
      key: 'tsc:apps-api',
    })
    expect(matchToolArgs('tsc', ['-b', 'packages/sdk'], { cwd })).toMatchObject({
      jobClass: 'check',
      key: 'tsc:packages-sdk',
    })
    expect(matchToolArgs('vue-tsc', ['--noEmit'], { cwd })).toMatchObject({
      jobClass: 'check',
      key: 'vue-tsc:apps-web',
    })
    expect(matchToolArgs('pnpm', ['exec', 'tsc', '-p', 'apps/api'], { cwd })).toMatchObject({
      jobClass: 'check',
      key: 'tsc:apps-api',
    })
    expect(matchToolArgs('pnpm', ['--silent', '--filter', '@876/api', 'dlx', 'tsc'], { cwd })).toMatchObject({
      jobClass: 'check',
      key: 'tsc:876-api',
    })
    expect(matchToolArgs('pnpm', ['typecheck'], { cwd })).toMatchObject({
      jobClass: 'check',
      key: 'pnpm-typecheck:apps-web',
    })
    expect(matchToolArgs('pnpm', ['run', 'typecheck:all'], { cwd })).toMatchObject({
      jobClass: 'check',
      key: 'pnpm-typecheck:apps-web',
    })
    expect(matchToolArgs('turbo', ['typecheck', '--filter=@876/cli'], { cwd })).toMatchObject({
      jobClass: 'check',
      key: 'turbo-typecheck:876-cli',
    })
    expect(matchToolArgs('turbo', ['run', 'typecheck'], { cwd })).toMatchObject({
      jobClass: 'check',
      key: 'turbo-typecheck:apps-web',
    })
    expect(matchToolArgs('mypy', ['src'], { cwd })).toMatchObject({
      jobClass: 'check',
      key: 'mypy:apps-web',
    })
    expect(matchToolArgs('pyright', [], { cwd })).toMatchObject({
      jobClass: 'check',
      key: 'pyright:apps-web',
    })
    expect(matchToolArgs('cargo', ['+nightly', 'check', '--package', 'core'], { cwd })).toMatchObject({
      jobClass: 'check',
      key: 'cargo-check:core',
    })
    expect(matchToolArgs('cargo', ['clippy'], { cwd })).toMatchObject({
      jobClass: 'check',
      key: 'cargo-clippy:apps-web',
    })
    expect(matchToolArgs('go', ['vet', './...'], { cwd })).toMatchObject({
      jobClass: 'check',
      key: 'go-vet:apps-web',
    })
    expect(matchToolArgs('eslint', ['.'], { cwd })).toMatchObject({
      jobClass: 'check',
      key: 'eslint:apps-web',
    })
    expect(matchToolArgs('eslint', ['src'], { cwd })).toMatchObject({
      jobClass: 'check',
      key: 'eslint:apps-web',
    })
    expect(matchToolArgs('eslint', ['src/index.ts'], { cwd })).toBeNull()
  })

  it('matches all test signatures', () => {
    expect(matchToolArgs('vitest', ['run', '--project', 'cli'], { cwd })).toMatchObject({
      jobClass: 'test',
      key: 'vitest:cli',
    })
    expect(matchToolArgs('jest', [], { cwd })).toMatchObject({
      jobClass: 'test',
      key: 'jest:apps-web',
    })
    expect(matchToolArgs('playwright', ['test', '--project', 'chromium'], { cwd })).toMatchObject({
      jobClass: 'test',
      key: 'playwright-test:chromium',
    })
    expect(matchToolArgs('pytest', ['-v', 'tests/'], { cwd })).toMatchObject({
      jobClass: 'test',
      key: 'pytest:apps-web',
    })
    expect(matchToolArgs('cargo', ['test'], { cwd })).toMatchObject({
      jobClass: 'test',
      key: 'cargo-test:apps-web',
    })
    expect(matchToolArgs('go', ['test', './...'], { cwd })).toMatchObject({
      jobClass: 'test',
      key: 'go-test:apps-web',
    })
    expect(matchToolArgs('mvn', ['test', '-pl', 'module-a'], { cwd })).toMatchObject({
      jobClass: 'test',
      key: 'mvn-test:module-a',
    })
    expect(matchToolArgs('gradle', ['test'], { cwd })).toMatchObject({
      jobClass: 'test',
      key: 'gradle-test:apps-web',
    })
  })

  it('matches all build and install signatures, and respects compiler multi-source/-j conditions', () => {
    expect(matchToolArgs('next', ['build'], { cwd })).toMatchObject({
      jobClass: 'build',
      key: 'next-build:apps-web',
    })
    expect(matchToolArgs('vite', ['build'], { cwd })).toMatchObject({
      jobClass: 'build',
      key: 'vite-build:apps-web',
    })
    expect(matchToolArgs('turbo', ['build'], { cwd })).toMatchObject({
      jobClass: 'build',
      key: 'turbo-build:apps-web',
    })
    expect(matchToolArgs('tsup', [], { cwd })).toMatchObject({
      jobClass: 'build',
      key: 'tsup:apps-web',
    })
    expect(matchToolArgs('webpack', [], { cwd })).toMatchObject({
      jobClass: 'build',
      key: 'webpack:apps-web',
    })
    expect(matchToolArgs('cargo', ['build', '--release'], { cwd })).toMatchObject({
      jobClass: 'build',
      key: 'cargo-build:apps-web',
    })
    expect(matchToolArgs('go', ['build', './...'], { cwd })).toMatchObject({
      jobClass: 'build',
      key: 'go-build:apps-web',
    })
    expect(matchToolArgs('make', ['-j4'], { cwd })).toMatchObject({
      jobClass: 'build',
      key: 'make:apps-web',
    })
    expect(matchToolArgs('cmake', ['--build', 'out'], { cwd })).toMatchObject({
      jobClass: 'build',
      key: 'cmake-build:apps-web',
    })
    expect(matchToolArgs('cmake', ['-B', 'out'], { cwd })).toBeNull()
    expect(matchToolArgs('ninja', ['-C', 'out'], { cwd })).toMatchObject({
      jobClass: 'build',
      key: 'ninja:out',
    })
    expect(matchToolArgs('gcc', ['-c', 'one.c', '-o', 'one.o'], { cwd })).toBeNull()
    expect(matchToolArgs('gcc', ['-j4', 'one.c'], { cwd })).toMatchObject({
      jobClass: 'build',
      key: 'gcc:apps-web',
    })
    expect(matchToolArgs('g++', ['one.cc', 'two.cc', '-o', 'app'], { cwd })).toMatchObject({
      jobClass: 'build',
      key: 'gpp:apps-web',
    })
    expect(matchToolArgs('clang', ['one.c', 'two.c'], { cwd })).toMatchObject({
      jobClass: 'build',
      key: 'clang:apps-web',
    })
    expect(matchToolArgs('gradle', ['build'], { cwd })).toMatchObject({
      jobClass: 'build',
      key: 'gradle-build:apps-web',
    })
    expect(matchToolArgs('mvn', ['package'], { cwd })).toMatchObject({
      jobClass: 'build',
      key: 'mvn-package:apps-web',
    })
    expect(matchToolArgs('docker', ['build', '.'], { cwd })).toMatchObject({
      jobClass: 'build',
      key: 'docker-build:apps-web',
    })
    expect(matchToolArgs('docker', ['compose', 'build'], { cwd })).toMatchObject({
      jobClass: 'build',
      key: 'docker-compose-build:apps-web',
    })

    expect(matchToolArgs('pnpm', ['install'], { cwd })).toMatchObject({
      jobClass: 'install',
      key: 'pnpm-install:apps-web',
    })
    expect(matchToolArgs('pnpm', ['i', '--frozen-lockfile'], { cwd })).toMatchObject({
      jobClass: 'install',
      key: 'pnpm-install:apps-web',
    })
    expect(matchToolArgs('npm', ['ci'], { cwd })).toMatchObject({
      jobClass: 'install',
      key: 'npm-ci:apps-web',
    })
    expect(matchToolArgs('pip', ['install', '-e', '.'], { cwd })).toMatchObject({
      jobClass: 'install',
      key: 'pip-install:apps-web',
    })
    expect(matchToolArgs('uv', ['sync'], { cwd })).toMatchObject({
      jobClass: 'install',
      key: 'uv-sync:apps-web',
    })
    expect(matchToolArgs('poetry', ['install'], { cwd })).toMatchObject({
      jobClass: 'install',
      key: 'poetry-install:apps-web',
    })
    expect(matchToolArgs('cargo', ['fetch'], { cwd })).toMatchObject({
      jobClass: 'install',
      key: 'cargo-fetch:apps-web',
    })
  })

  it('routes the commands that starved hz-main: tsgo, pnpm test/build, vitest and next build (PROJ-216)', () => {
    expect(matchToolArgs('tsgo', ['--noEmit', '-p', 'apps/api'], { cwd })).toMatchObject({
      jobClass: 'check',
      key: 'tsgo:apps-api',
    })
    expect(matchToolArgs('pnpm', ['exec', 'tsgo', '--noEmit'], { cwd })).toMatchObject({
      jobClass: 'check',
    })
    expect(matchToolArgs('npx', ['tsgo'], { cwd })).toMatchObject({ jobClass: 'check' })
    expect(matchToolArgs('pnpm', ['test'], { cwd })).toMatchObject({
      jobClass: 'test',
      key: 'pnpm-test:apps-web',
    })
    expect(matchToolArgs('pnpm', ['--filter', '@876/api', 'run', 'test'], { cwd })).toMatchObject({
      jobClass: 'test',
      key: 'pnpm-test:876-api',
    })
    expect(matchToolArgs('pnpm', ['vitest', 'run'], { cwd })).toMatchObject({ jobClass: 'test' })
    expect(matchToolArgs('pnpm', ['build'], { cwd })).toMatchObject({
      jobClass: 'build',
      key: 'pnpm-build:apps-web',
    })
    expect(matchToolArgs('pnpm', ['next', 'build'], { cwd })).toMatchObject({ jobClass: 'build' })
    expect(matchToolArgs('pnpm', ['install'], { cwd })).toMatchObject({ jobClass: 'install' })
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
    await expect(loadSignatures(home)).resolves.toEqual(mergeSignatures(DEFAULT_SIGNATURES, []))

    const configDir = join(home, '.876')
    await mkdir(configDir, { recursive: true })
    await writeFile(
      userSignaturesPath(home),
      JSON.stringify([
        { tool: 'tsc', argv: [], class: 'check', key: 'custom-tsc:{cwd}' },
        { tool: 'tsup', argv: [], disabled: true },
        { tool: 'bazel', argv: ['build'], class: 'build', key: 'bazel-build:{cwd}' },
      ]),
    )

    const loaded = await loadSignatures(home)
    expect(matchToolArgs('tsc', [], { cwd: '/repo/web', signatures: loaded })).toMatchObject({
      key: 'custom-tsc:web',
    })
    expect(matchToolArgs('tsup', [], { cwd: '/repo/web', signatures: loaded })).toBeNull()
    expect(matchToolArgs('bazel', ['build', '//...'], { cwd: '/repo/web', signatures: loaded })).toMatchObject({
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
      JSON.stringify([{ tool: 'eight76', argv: ['deploy'], class: 'deploy', key: 'deploy:prod' }]),
    )
    await expect(loadSignatures(home)).rejects.toThrow(/check, test, build or install/)
  })

  it('matches raw process argv including node/python interpreter wrappers and shell command lines', () => {
    expect(
      matchCommandArgv(['/usr/bin/node', '/repo/node_modules/typescript/bin/tsc', '-p', 'apps/api'], {
        cwd: '/repo',
      }),
    ).toMatchObject({ jobClass: 'check', key: 'tsc:apps-api' })

    expect(
      matchCommandArgv(['/usr/bin/python3', '-m', 'pytest', 'tests/'], { cwd: '/repo' }),
    ).toMatchObject({ jobClass: 'test', key: 'pytest:repo' })

    expect(matchCommandArgv(['node', '-e', 'console.log(1)'], { cwd: '/repo' })).toBeNull()
    expect(matchCommandArgv(['python3', '-c', 'print(1)'], { cwd: '/repo' })).toBeNull()

    expect(
      matchCommandLine('pnpm --filter "@876/api" exec tsc --noEmit', { cwd: '/repo' }),
    ).toMatchObject({ jobClass: 'check', key: 'tsc:876-api' })
  })
})
