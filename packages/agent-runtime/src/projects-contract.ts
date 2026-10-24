import { createHash } from 'node:crypto'
import { readFile, mkdir, writeFile, lstat } from 'node:fs/promises'
import { resolve, dirname } from 'node:path'
import { AGENT_INSTRUCTIONS } from '@876/projects/guidance/agent-instructions'

const digest = (value: string) =>
  `sha256:${createHash('sha256').update(value).digest('hex')}`
const end = '<!-- 876-projects:end -->'
export const projectsManagedBlock = `<!-- 876-projects:start contract=7 digest=${digest(AGENT_INSTRUCTIONS)} -->\n${AGENT_INSTRUCTIONS}\n${end}`
export const projectsCoreFile = `<!-- 876-projects:contract version=7 digest=${digest(AGENT_INSTRUCTIONS)} -->\n${AGENT_INSTRUCTIONS}\n`

async function optionalRead(path: string) {
  try {
    return await readFile(path, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw error
  }
}
function markers(text: string) {
  const starts = [...text.matchAll(/<!-- 876-projects:start[^\n]*-->/g)]
  const ends = [...text.matchAll(/<!-- 876-projects:end -->/g)]
  if (!starts.length && !ends.length && !text.includes('<!-- 876-projects:'))
    return null
  if (
    starts.length !== 1 ||
    ends.length !== 1 ||
    (text.match(/<!-- 876-projects:start/g) ?? []).length !== 1 ||
    (text.match(/<!-- 876-projects:end/g) ?? []).length !== 1 ||
    starts[0]!.index! >= ends[0]!.index!
  )
    throw new Error(
      'Corrupted 876 Projects markers. Restore the marked block from version control before running init; content was not changed.'
    )
  return { start: starts[0]!.index!, end: ends[0]!.index! + end.length }
}
export function updateProjectsBlock(text: string) {
  const range = markers(text)
  if (!range)
    return `${text}${text && !text.endsWith('\n') ? '\n' : ''}${text ? '\n' : ''}${projectsManagedBlock}\n`
  return (
    text.slice(0, range.start) + projectsManagedBlock + text.slice(range.end)
  )
}

export async function inspectProjectsContract(root: string) {
  const core = await optionalRead(
    resolve(root, '.agents/rules/876-projects.md')
  )
  let state: 'current' | 'stale' | 'missing' | 'edited-by-hand' = 'missing'
  if (core !== null) {
    if (core === projectsCoreFile) state = 'current'
    else {
      const header = core.match(
        /^<!-- 876-projects:contract version=(\d+) digest=(sha256:[a-f0-9]{64}) -->\n/
      )
      state =
        header &&
        Number(header[1]) < 7 &&
        digest(core.slice(header[0].length)) === header[2]
          ? 'stale'
          : 'edited-by-hand'
    }
  }
  for (const file of ['AGENTS.md', 'CLAUDE.md']) {
    const agents = await optionalRead(resolve(root, file))
    if (
      file === 'CLAUDE.md' &&
      agents &&
      /^\s*@(?:\.\/)?AGENTS\.md\s*$/m.test(agents)
    )
      continue
    if (agents !== null) {
      try {
        const range = markers(agents)
        if (!range && state === 'current') state = 'missing'
        else if (
          range &&
          agents.slice(range.start, range.end) !== projectsManagedBlock
        ) {
          const block = agents.slice(range.start, range.end)
          const header = block.match(
            /^<!-- 876-projects:start contract=(\d+) digest=(sha256:[a-f0-9]{64}) -->\n/
          )
          state =
            header &&
            Number(header[1]) < 7 &&
            digest(block.slice(header[0].length, -end.length - 1)) ===
              header[2] &&
            state !== 'edited-by-hand'
              ? 'stale'
              : 'edited-by-hand'
        }
      } catch {
        state = 'edited-by-hand'
      }
    } else if (state === 'current') state = 'missing'
  }
  return {
    state,
    coreVersion: 7,
    guidanceMode: state === 'missing' ? 'mcp-only-degraded' : 'repository',
    remediation:
      state === 'current'
        ? null
        : 'Run eight76 setup after reviewing local edits.',
  }
}

export async function projectsRepositoryRoot(path: string) {
  let current = resolve(path)
  for (;;) {
    try {
      await lstat(resolve(current, '.git'))
      return current
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    }
    const parent = dirname(current)
    if (parent === current) return resolve(path)
    current = parent
  }
}

export async function initProjectsContract(root: string, dryRun = false) {
  for (const file of ['AGENTS.md', 'CLAUDE.md']) {
    const text = await optionalRead(resolve(root, file))
    if (text !== null) markers(text)
  }
  const health = await inspectProjectsContract(root)
  if (health.state === 'edited-by-hand')
    throw new Error(
      'Managed Projects contract was edited by hand. Review and restore it before init; no files were changed.'
    )
  const mutations: Array<{ path: string; content: string }> = []
  for (const name of ['AGENTS.md', 'CLAUDE.md']) {
    const path = resolve(root, name)
    const text = (await optionalRead(path)) ?? ''
    if (name === 'CLAUDE.md' && /^\s*@(?:\.\/)?AGENTS\.md\s*$/m.test(text))
      continue
    const content = updateProjectsBlock(text)
    if (text !== content) mutations.push({ path, content })
  }
  const corePath = resolve(root, '.agents/rules/876-projects.md')
  if ((await optionalRead(corePath)) !== projectsCoreFile)
    mutations.push({ path: corePath, content: projectsCoreFile })
  // Preflight every target before any mutation; never follow instruction-file symlinks outside the repo.
  for (const mutation of mutations) {
    let path = mutation.path
    while (path !== resolve(root)) {
      try {
        if ((await lstat(path)).isSymbolicLink())
          throw new Error(`Refusing managed write through symlink: ${path}`)
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
      }
      path = dirname(path)
    }
  }
  if (!dryRun)
    for (const mutation of mutations) {
      await mkdir(dirname(mutation.path), { recursive: true })
      await writeFile(mutation.path, mutation.content, 'utf8')
    }
  return {
    dryRun,
    mutations,
    health: dryRun ? health : await inspectProjectsContract(root),
  }
}
