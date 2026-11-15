import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

import {
  checkLocalDependencies,
  collectBillOfMaterials,
  LocalDependencyError,
  parseLockfileImporter,
} from './bill-of-materials.js'

const tempDirs: string[] = []

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

function makeTempDir(prefix = 'eight76-bom-test-'): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

describe('bill-of-materials', () => {
  it('collects @876/* workspace and registry dependencies with commit SHA', async () => {
    const repo = makeTempDir()
    const sdkDir = path.join(repo, 'packages', 'sdk')
    const cliDir = path.join(repo, 'packages', 'cli')
    fs.mkdirSync(sdkDir, { recursive: true })
    fs.mkdirSync(cliDir, { recursive: true })

    fs.writeFileSync(
      path.join(sdkDir, 'package.json'),
      JSON.stringify({ name: '@876/sdk', version: '0.2.1' })
    )
    fs.writeFileSync(
      path.join(cliDir, 'package.json'),
      JSON.stringify({ name: '@876/cli', version: '0.3.0' })
    )
    fs.writeFileSync(
      path.join(repo, 'pnpm-lock.yaml'),
      [
        'lockfileVersion: "9.0"',
        'importers:',
        '  packages/cli:',
        '    dependencies:',
        "      '@876/sdk':",
        '        specifier: workspace:*',
        '        version: link:../sdk',
        "      '@876/logger':",
        '        specifier: 0.1.4',
        '        version: 0.1.4',
        '',
      ].join('\n')
    )

    const pnpmJson = JSON.stringify([
      {
        name: '@876/cli',
        version: '0.3.0',
        path: cliDir,
        dependencies: {
          '@876/sdk': {
            from: '@876/sdk',
            version: 'link:../sdk',
            path: sdkDir,
            dependencies: {
              zod: {
                from: 'zod',
                version: '4.4.3',
                resolved: 'https://registry.npmjs.org/zod/-/zod-4.4.3.tgz',
              },
            },
          },
          '@876/logger': {
            from: '@876/logger',
            version: '0.1.4',
            resolved: 'https://registry.npmjs.org/@876/logger/-/logger-0.1.4.tgz',
          },
          vitest: {
            from: 'vitest',
            version: '4.1.11',
          },
        },
      },
    ])

    const bom = await collectBillOfMaterials({
      repoRoot: repo,
      packageName: '@876/cli',
      commitSha: 'deadbeef1234',
      unitDir: cliDir,
      execPnpm: async (args) => {
        expect(args).toEqual([
          'list',
          '--json',
          '--depth',
          'Infinity',
          '--filter',
          '@876/cli',
        ])
        return { stdout: pnpmJson, stderr: '', exitCode: 0 }
      },
    })

    expect(bom).toEqual([
      {
        package: '@876/logger',
        version: '0.1.4',
        source: 'registry',
        commit: 'deadbeef1234',
      },
      {
        package: '@876/sdk',
        version: '0.2.1',
        source: 'workspace',
        commit: 'deadbeef1234',
      },
    ])
  })

  it('parses pnpm-lock.yaml importer entries', () => {
    const parsed = parseLockfileImporter(
      [
        'importers:',
        '  cli:',
        '    dependencies:',
        "      '@876/projects':",
        '        specifier: workspace:^',
        '        version: link:../sdk',
        '    devDependencies:',
        '      vitest:',
        '        specifier: 4.1.11',
        '        version: 4.1.11',
        '  mcp:',
        '    dependencies:',
        '      zod:',
        '        specifier: 4.4.3',
        '        version: 4.4.3',
      ].join('\n'),
      'cli'
    )
    expect(parsed.get('@876/projects')).toEqual({
      specifier: 'workspace:^',
      version: 'link:../sdk',
    })
    expect(parsed.get('vitest')).toEqual({
      specifier: '4.1.11',
      version: '4.1.11',
    })
    expect(parsed.has('zod')).toBe(false)
  })

  it('allows link: dependencies inside repoRoot and rejects link:/file: outside repoRoot', () => {
    const outer = makeTempDir('eight76-outer-')
    const repo = path.join(outer, 'repo')
    const external = path.join(outer, 'external-pkg')
    const pkgA = path.join(repo, 'packages', 'a')
    const pkgB = path.join(repo, 'packages', 'b')
    fs.mkdirSync(pkgA, { recursive: true })
    fs.mkdirSync(pkgB, { recursive: true })
    fs.mkdirSync(external, { recursive: true })

    // Inside repoRoot -> allowed
    fs.writeFileSync(
      path.join(pkgA, 'package.json'),
      JSON.stringify({
        name: '@876/a',
        version: '0.1.0',
        dependencies: { '@876/b': 'link:../b' },
      })
    )
    expect(() =>
      checkLocalDependencies({ repoRoot: repo, unitDir: pkgA, unitLabel: 'pkg-a' })
    ).not.toThrow()

    // Outside repoRoot in package.json -> refused with exact guidance message
    fs.writeFileSync(
      path.join(pkgA, 'package.json'),
      JSON.stringify({
        name: '@876/a',
        version: '0.1.0',
        dependencies: { '@876/ext': 'file:../../../external-pkg' },
      })
    )
    expect(() =>
      checkLocalDependencies({ repoRoot: repo, unitDir: pkgA, unitLabel: 'pkg-a' })
    ).toThrowError(LocalDependencyError)
    expect(() =>
      checkLocalDependencies({ repoRoot: repo, unitDir: pkgA, unitLabel: 'pkg-a' })
    ).toThrow(
      'pkg-a depends on @876/ext through file:../../../external-pkg, a path outside this repository. Releases must use workspace or registry versions.'
    )

    // Clean package.json, but lockfile has link: outside repoRoot -> refused
    fs.writeFileSync(
      path.join(pkgA, 'package.json'),
      JSON.stringify({ name: '@876/a', version: '0.1.0' })
    )
    fs.writeFileSync(
      path.join(repo, 'pnpm-lock.yaml'),
      [
        'importers:',
        '  packages/a:',
        '    dependencies:',
        "      '@876/ext':",
        '        specifier: link:../../../external-pkg',
        '        version: link:../../../external-pkg',
      ].join('\n')
    )
    expect(() =>
      checkLocalDependencies({ repoRoot: repo, unitDir: pkgA, unitLabel: 'pkg-a' })
    ).toThrow(
      'pkg-a depends on @876/ext through link:../../../external-pkg, a path outside this repository. Releases must use workspace or registry versions.'
    )
  })
})
