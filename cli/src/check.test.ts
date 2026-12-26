import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { commandCheck } from './check.js'

const roots: string[] = []
afterEach(() => {
  for (const root of roots.splice(0))
    rmSync(root, { force: true, recursive: true })
})

function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'changed-check-'))
  roots.push(root)
  const runtime = { name: '@876/agent-runtime', path: join(root, 'cli') }
  const mcp = { name: '@876/projects-mcp', path: join(root, 'mcp') }
  mkdirSync(join(runtime.path, 'src'), { recursive: true })
  for (const name of [
    'engine.ts',
    'engine.test.ts',
    'engine-board.test.ts',
    'new.test.ts',
    'other.test.ts',
  ]) {
    writeFileSync(join(runtime.path, 'src', name), '')
  }
  const output = { log: vi.fn(), error: vi.fn() }
  const calls: string[][] = []
  const execute = vi.fn(
    (program: string, args: string[], _cwd: string, capture: boolean) => {
      if (program === 'git') {
        if (args[0] === 'rev-parse') return { status: 0, stdout: root + '\n' }
        if (args[0] === 'diff')
          return { status: 0, stdout: 'cli/src/engine.ts\0' }
        return { status: 0, stdout: 'cli/src/new.test.ts\0plans/report.md\0' }
      }
      if (capture)
        return {
          status: 0,
          stdout: JSON.stringify(
            args[0] === '-r'
              ? [{ name: 'root', path: root }, runtime, mcp]
              : [runtime, mcp]
          ),
        }
      calls.push(args)
      return { status: 0, stdout: '' }
    }
  )
  return { root, runtime, mcp, output, execute, calls }
}

describe('eight76 check --changed', () => {
  it('runs changed and sibling tests with import-aware selection and typechecks touched workspaces', () => {
    const { root, runtime, mcp, output, execute, calls } = fixture()
    const related = [
      'engine.ts',
      'engine-board.test.ts',
      'engine.test.ts',
      'new.test.ts',
    ].map((name) => join(runtime.path, 'src', name))
    const result = commandCheck(['--changed'], output, root, execute)
    expect(result).toBe(0)
    expect(calls).toEqual([
      [
        '--filter',
        runtime.name,
        'exec',
        'vitest',
        'related',
        '--run',
        '--passWithNoTests',
        ...related,
      ],
      ['--filter', runtime.name, 'typecheck'],
      [
        '--filter',
        mcp.name,
        'exec',
        'vitest',
        'related',
        '--run',
        '--passWithNoTests',
        ...related,
      ],
    ])
    expect(output.error).not.toHaveBeenCalled()
  })

  it('still typechecks when related tests fail and returns a failing exit code', () => {
    const { root, output, execute, calls } = fixture()
    const original = execute.getMockImplementation()!
    execute.mockImplementation((...args) => {
      const result = original(...args)
      return args[1].includes('related') ? { ...result, status: 1 } : result
    })
    const result = commandCheck(['--changed'], output, root, execute)
    expect(result).toBe(1)
    expect(calls[1]).toEqual(['--filter', '@876/agent-runtime', 'typecheck'])
  })

  it('runs the touched package suite when the changed source was deleted', () => {
    const { root, runtime, output, execute, calls } = fixture()
    rmSync(join(runtime.path, 'src', 'engine.ts'))
    const result = commandCheck(['--changed'], output, root, execute)
    expect(result).toBe(0)
    expect(calls[0]).toEqual([
      '--filter',
      runtime.name,
      'exec',
      'vitest',
      'run',
    ])
  })

  it('rejects unsupported arguments without running checks', () => {
    const { root, output, execute } = fixture()
    const result = commandCheck(['--unknown'], output, root, execute)
    expect(result).toBe(2)
    expect(execute).not.toHaveBeenCalled()
  })
})
