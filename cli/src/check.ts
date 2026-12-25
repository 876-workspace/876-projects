import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import {
  basename,
  dirname,
  extname,
  isAbsolute,
  relative,
  resolve,
  sep,
} from 'node:path'
import type { CliOutput } from './cli.js'

const spawn: typeof spawnSync =
  process.platform === 'win32'
    ? createRequire(import.meta.url)('cross-spawn').sync
    : spawnSync

type Workspace = { name: string; path: string }
type Run = (
  program: string,
  args: string[],
  cwd: string,
  capture: boolean
) => { status: number; stdout: string }

const run: Run = (program, args, cwd, capture) => {
  const result = spawn(program, args, {
    cwd,
    encoding: 'utf8',
    stdio: capture ? ['ignore', 'pipe', 'inherit'] : 'inherit',
    maxBuffer: 16 * 1024 * 1024,
  })
  if (result.error) throw result.error
  return { status: result.status ?? 1, stdout: result.stdout ?? '' }
}

function contains(directory: string, file: string): boolean {
  const path = relative(directory, file)
  return !isAbsolute(path) && path !== '..' && !path.startsWith(`..${sep}`)
}

const sourceFile = /\.[cm]?[jt]sx?$/
const testFile = /\.(test|spec)\.[cm]?[jt]sx?$/

/** Include colocated tests even when their subject is loaded at runtime. */
function relatedPaths(file: string): string[] {
  if (!existsSync(file) || !sourceFile.test(file) || testFile.test(file))
    return [file]
  const stem = basename(file, extname(file))
  const siblings = readdirSync(dirname(file)).filter(
    (name) =>
      testFile.test(name) &&
      ['.', '-'].some((separator) => name.startsWith(stem + separator))
  )
  return [file, ...siblings.map((name) => resolve(dirname(file), name))]
}

export function commandCheck(
  args: string[],
  out: CliOutput,
  cwd = process.cwd(),
  execute: Run = run
): number {
  const usage = 'Usage: eight76 check --changed'
  if (args.length === 1 && ['--help', '-h'].includes(args[0]!)) {
    out.log(usage)
    return 0
  }
  if (args.length !== 1 || args[0] !== '--changed') {
    out.log(usage)
    return 2
  }
  const capture = (program: string, command: string[], directory: string) => {
    const result = execute(program, command, directory, true)
    if (result.status !== 0)
      throw new Error(
        `${program} ${command.join(' ')} failed (${result.status})`
      )
    return result.stdout
  }
  try {
    const root = capture('git', ['rev-parse', '--show-toplevel'], cwd).trim()
    const paths = [
      ...new Set([
        ...capture(
          'git',
          ['diff', '--name-only', '--no-renames', '-z', 'HEAD', '--'],
          root
        ).split('\0'),
        ...capture(
          'git',
          ['ls-files', '--others', '--exclude-standard', '-z'],
          root
        ).split('\0'),
      ]),
    ].filter(
      (path) => path && !/\.md$/i.test(path) && !path.startsWith('plans/')
    )
    if (!paths.length) {
      out.log('No changed code or configuration files.')
      return 0
    }
    const workspaces: Workspace[] = JSON.parse(
      capture('pnpm', ['-r', 'list', '--depth', '-1', '--json'], root)
    )
    workspaces.sort((a, b) => b.path.length - a.path.length)
    const touched = new Map<string, string[]>()
    for (const path of paths) {
      const file = resolve(root, path)
      const owner = workspaces.find((workspace) =>
        contains(workspace.path, file)
      )
      if (!owner) throw new Error(`No workspace owns ${path}`)
      const files = touched.get(owner.name) ?? []
      files.push(file)
      touched.set(owner.name, files)
    }
    const filters = [...touched.keys()].flatMap((name) => [
      '--filter',
      `...${name}`,
    ])
    const affected: Workspace[] = JSON.parse(
      capture('pnpm', [...filters, 'list', '--depth', '-1', '--json'], root)
    )
    const related = [
      ...new Set(
        [...touched.values()].flatMap((files) => files.flatMap(relatedPaths))
      ),
    ]
    let failed = false
    const check = (workspace: Workspace, command: string[]) => {
      const args = ['--filter', workspace.name, ...command]
      out.log(`pnpm ${args.map((arg) => JSON.stringify(arg)).join(' ')}`)
      const result = execute('pnpm', args, root, false)
      out.log(
        `${workspace.name}: ${result.status === 0 ? 'passed' : `failed (${result.status})`}`
      )
      failed ||= result.status !== 0
    }
    for (const workspace of affected) {
      const ownFiles = touched.get(workspace.name) ?? []
      // A deleted source or changed config can invalidate the import graph.
      const fullSuite = ownFiles.some(
        (file) =>
          !existsSync(file) ||
          !sourceFile.test(file) ||
          /\.config\.[cm]?[jt]s$/.test(file)
      )
      check(
        workspace,
        fullSuite
          ? ['exec', 'vitest', 'run']
          : [
              'exec',
              'vitest',
              'related',
              '--run',
              '--passWithNoTests',
              ...related,
            ]
      )
      if (touched.has(workspace.name)) check(workspace, ['typecheck'])
    }
    return failed ? 1 : 0
  } catch (error) {
    ;(out.error ?? out.log)(
      `Changed check failed: ${error instanceof Error ? error.message : String(error)}`
    )
    return 1
  }
}
