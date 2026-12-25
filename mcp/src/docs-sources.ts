import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { realpath } from 'node:fs/promises'
import { promisify } from 'node:util'
import { normalizeRepositoryPath } from '@876/projects/contracts'

const execute = promisify(execFile)
const MAX_SOURCE_BYTES = 1048576

/** Git in `directory`, never in the repository an inherited GIT_DIR names. */
async function git(directory: string, args: string[]): Promise<Buffer> {
  const {
    GIT_DIR: _dir,
    GIT_WORK_TREE: _tree,
    GIT_COMMON_DIR: _common,
    ...env
  } = process.env
  const result = await execute('git', ['-C', directory, ...args], {
    timeout: 10000,
    maxBuffer: MAX_SOURCE_BYTES + 1,
    encoding: 'buffer',
    env: { ...env, GIT_TERMINAL_PROMPT: '0' },
  })
  return result.stdout
}

const gitText = async (directory: string, args: string[]) =>
  (await git(directory, args)).toString('utf8').trim()

export class MissingSource extends Error {}

export type DocsSources = {
  /** The repository root, or the folder itself outside a repository. */
  root: string
  /** Short content hash of a repository-relative file. */
  hash(path: string): Promise<string>
}

/**
 * The files `docs.write` anchors to: the checkout that holds `directory`, or
 * one commit of it. A checkout file is read with `hashFile`.
 */
export async function openDocsSources(
  directory: string,
  commit: string | undefined,
  hashFile: (root: string, path: string) => Promise<string>
): Promise<DocsSources> {
  const folder = await realpath(directory).catch(() => {
    throw new Error(`folder ${directory} does not exist`)
  })
  const root = await gitText(folder, ['rev-parse', '--show-toplevel']).catch(
    () => null
  )

  if (commit === undefined) {
    const base = root ?? folder
    return {
      root: base,
      async hash(path) {
        try {
          return await hashFile(base, path)
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code === 'ENOENT')
            throw new MissingSource(
              `'${path}' is missing, looked for in ${base}`
            )
          throw error
        }
      },
    }
  }

  if (root === null)
    throw new Error(`commit needs a Git repository; ${folder} is not in one`)
  const sha = await gitText(root, [
    'rev-parse',
    '--verify',
    '--quiet',
    '--end-of-options',
    `${commit}^{commit}`,
  ]).catch(() => {
    throw new Error(`commit '${commit}' is not in ${root}`)
  })
  return {
    root,
    async hash(path) {
      normalizeRepositoryPath(path)
      const entry = await gitText(root, [
        '--literal-pathspecs',
        'ls-tree',
        '--long',
        '--full-tree',
        sha,
        '--',
        path,
      ])
      if (!entry)
        throw new MissingSource(
          `'${path}' is missing, looked for in commit ${sha} of ${root}`
        )
      const [mode, , object, size] = entry.split(/\s+/)
      // A link in a commit can point anywhere, so only files are read.
      if (!mode!.startsWith('100') || Number(size) > MAX_SOURCE_BYTES)
        throw new Error(`'${path}' must be a regular file under 1 MB`)
      return createHash('sha256')
        .update(await git(root, ['show', object!]))
        .digest('hex')
        .slice(0, 16)
    },
  }
}
