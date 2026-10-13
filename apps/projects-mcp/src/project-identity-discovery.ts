import { constants } from 'node:fs'
import { open, realpath } from 'node:fs/promises'
import { join, relative, resolve } from 'node:path'
import { z } from 'zod'
import {
  repositoryRootPathSchema,
  type ProjectIdentityObservation,
} from '@876/projects/project-identity'

const packageSchema = z.object({
  dependencies: z.record(z.string(), z.unknown()).optional(),
  devDependencies: z.record(z.string(), z.unknown()).optional(),
})

async function readManifest(path: string) {
  let handle
  try {
    handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW)
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT')
      return null
    throw error
  }
  try {
    const stat = await handle.stat()
    if (!stat.isFile() || stat.size > 65536)
      throw new Error('Manifest must be a regular file under 64 KB.')
    const buffer = Buffer.alloc(65537)
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0)
    if (bytesRead > 65536) throw new Error('Manifest exceeds 64 KB.')
    return buffer.subarray(0, bytesRead).toString('utf8')
  } finally {
    await handle.close()
  }
}

export async function discoverProjectIdentity(
  directory: string,
  rootPath: string,
  observedRevision: string | null
): Promise<ProjectIdentityObservation> {
  repositoryRootPathSchema.parse(rootPath)
  const repository = await realpath(directory)
  const root = await realpath(resolve(repository, rootPath))
  const rel = relative(repository, root)
  if (rel.startsWith('..') || rel.startsWith('/'))
    throw new Error('Project root must stay inside its repository.')
  const manifests: ProjectIdentityObservation['manifests'] = []
  for (const name of [
    'package.json',
    'pyproject.toml',
    'Cargo.toml',
    'go.mod',
  ]) {
    const text = await readManifest(join(root, name))
    if (text === null) continue
    let dependencies: string[] = []
    let language: string | null = null
    if (name === 'package.json') {
      let json: unknown
      try {
        json = JSON.parse(text)
      } catch {
        throw new Error('Invalid package manifest JSON.')
      }
      const parsed = packageSchema.safeParse(json)
      if (!parsed.success)
        throw new Error('Invalid package manifest dependency metadata.')
      dependencies = [
        ...new Set([
          ...Object.keys(parsed.data.dependencies ?? {}),
          ...Object.keys(parsed.data.devDependencies ?? {}),
        ]),
      ].sort()
      if (dependencies.length > 200)
        throw new Error('Manifest exceeds 200 dependency names.')
      language = dependencies.includes('typescript')
        ? 'TypeScript'
        : 'JavaScript'
    } else {
      language =
        name === 'pyproject.toml'
          ? 'Python'
          : name === 'Cargo.toml'
            ? 'Rust'
            : 'Go'
      dependencies = ['fastapi', 'django', 'flask'].filter((dependency) =>
        new RegExp(`(?:^|[\\s"'])${dependency}(?:[\\s="'])`, 'im').test(text)
      )
    }
    manifests.push({
      path: rootPath ? `${rootPath}/${name}` : name,
      dependencies,
      language,
    })
  }
  return { rootPath, observedRevision, manifests, entityKinds: [] }
}
