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
