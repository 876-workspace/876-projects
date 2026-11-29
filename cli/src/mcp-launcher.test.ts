import { execFileSync } from 'node:child_process'
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'

it('preserves the workspace and retains old snapshots across rebuilds', () => {
  const root = mkdtempSync(join(tmpdir(), 'mcp-launcher-'))
  try {
    const app = join(root, 'mcp')
    const bin = join(root, 'bin')
    mkdirSync(join(app, 'src'), { recursive: true })
    mkdirSync(join(root, 'sdk', 'src'), { recursive: true })
    mkdirSync(bin)
    const source = join(app, 'src', 'main.ts')
    writeFileSync(source, 'source')
    writeFileSync(
      join(bin, 'pnpm'),
      `#!/bin/bash\nwhile [[ "$1" != "--out-dir" ]]; do shift; done\nshift\nprintf 'console.log(JSON.stringify({cwd: process.cwd(), initCwd: process.env.INIT_CWD, file: import.meta.url}))' > "$1/index.js"\n`,
      { mode: 0o755 }
    )
    writeFileSync(join(app, 'package.json'), '{"type":"module"}')
    const script = fileURLToPath(
      new URL('../../scripts/876-projects-mcp', import.meta.url)
    )
    const run = (initCwd = root) =>
      JSON.parse(
        execFileSync('bash', [script], {
          cwd: root,
          env: {
            ...process.env,
            PROJECTS_MCP_DIR: app,
            INIT_CWD: initCwd,
            PATH: `${bin}:${process.env.PATH}`,
          },
          encoding: 'utf8',
        })
      ) as { cwd: string; initCwd: string; file: string }
    const first = run()
    const future = new Date(Date.now() + 2000)
    utimesSync(source, future, future)
    const second = run()
    expect(first.cwd).toBe(root)
    expect(first.initCwd).toBe(root)
    expect(second.cwd).toBe(root)
    expect(run(join(root, 'worker')).initCwd).toBe(join(root, 'worker'))
    expect(second.file).not.toBe(first.file)
    expect(readFileSync(new URL(first.file), 'utf8')).toContain('process.cwd()')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

it('builds managed mode from a clean origin/main checkout and records the revision', () => {
  const root = mkdtempSync(join(tmpdir(), 'mcp-launcher-managed-'))
  try {
    const git = (cwd: string, ...args: string[]) =>
      execFileSync(
        'git',
        [
          '-c',
          'user.name=t',
          '-c',
          'user.email=t@example.com',
          '-c',
          'commit.gpgsign=false',
          ...args,
        ],
        { cwd, encoding: 'utf8' }
      ).trim()
    const origin = join(root, 'origin')
    mkdirSync(join(origin, 'mcp', 'src'), { recursive: true })
    mkdirSync(join(origin, 'sdk', 'src'), { recursive: true })
    writeFileSync(join(origin, 'mcp', 'src', 'main.ts'), 'one')
    writeFileSync(join(origin, 'sdk', 'src', 'x.ts'), 'x')
    writeFileSync(join(origin, 'mcp', 'package.json'), '{"type":"module"}')
    writeFileSync(
      join(origin, '.gitignore'),
      'mcp/.mcp-builds/\nmcp/dist/\n'
    )
    git(origin, 'init', '--quiet', '-b', 'main')
    git(origin, 'add', '.')
    git(origin, 'commit', '--quiet', '-m', 'one')
    const bin = join(root, 'bin')
    mkdirSync(bin)
    writeFileSync(
      join(bin, 'pnpm'),
      `#!/bin/bash\nif [[ "$*" == *install* ]]; then exit 0; fi\nwhile [[ "$1" != "--out-dir" ]]; do shift; done\nshift\nprintf 'console.log(process.env.X)' > "$1/index.js"\n`,
      { mode: 0o755 }
    )
    const script = fileURLToPath(
      new URL('../../scripts/876-projects-mcp', import.meta.url)
    )
    const checkout = join(root, 'checkout')
    const run = () =>
      execFileSync('bash', [script], {
        cwd: root,
        env: {
          ...process.env,
          PROJECTS_MCP_DIR: '',
          PROJECTS_MCP_CHECKOUT: checkout,
          PROJECTS_MCP_REMOTE: origin,
          PROJECTS_MCP_FETCH_TTL: '0',
          PATH: `${bin}:${process.env.PATH}`,
        },
        encoding: 'utf8',
      })
    const recorded = () =>
      readFileSync(
        join(checkout, 'mcp', '.mcp-builds', 'current', 'REVISION'),
        'utf8'
      ).trim()
    const distRecorded = () =>
      readFileSync(
        join(checkout, 'mcp', 'dist', '.build-revision'),
        'utf8'
      ).trim()

    run()
    const first = git(origin, 'rev-parse', 'HEAD')
    expect(recorded()).toBe(first)
    expect(distRecorded()).toBe(first)

    // A developer edit in the managed checkout never reaches a build.
    writeFileSync(join(checkout, 'mcp', 'src', 'main.ts'), 'local edit')
    writeFileSync(join(origin, 'mcp', 'src', 'main.ts'), 'two')
    git(origin, 'commit', '--quiet', '-am', 'two')
    run()
    expect(recorded()).toBe(git(origin, 'rev-parse', 'HEAD'))
    expect(recorded()).not.toBe(first)
    expect(readFileSync(join(checkout, 'mcp', 'src', 'main.ts'), 'utf8')).toBe(
      'two'
    )
    expect(git(checkout, 'status', '--porcelain')).toBe('')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
