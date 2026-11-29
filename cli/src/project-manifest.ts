import fs from 'node:fs'
import path from 'node:path'
import { z } from 'zod'

export const PROJECT_MANIFEST_DIR = '.876'
export const PROJECT_MANIFEST_FILENAME = 'project.json'
export const PROJECT_MANIFEST_RELATIVE_PATH = '.876/project.json'

export const projectManifestSchema = z
  .object({
    organization: z.string().trim().min(1),
    project: z.string().trim().min(1),
    profile: z.string().trim().min(1),
  })
  .strict()

export type ProjectManifest = z.infer<typeof projectManifestSchema>

export type ProjectManifestResult =
  | {
      status: 'ok'
      path: string
      repoRoot: string
      manifest: ProjectManifest
    }
  | {
      status: 'missing'
    }
  | {
      status: 'invalid'
      path: string
      repoRoot: string
      error: string
    }

/**
 * Walk up from `cwd` looking for `.876/project.json`. Stops after checking a
 * git repository root (`.git`) so an unenrolled repo does not inherit an
 * unrelated parent directory's manifest.
 */
export function findProjectManifestPath(
  cwd: string = process.cwd()
): string | null {
  let dir = path.resolve(cwd)
  for (;;) {
    const candidate = path.join(
      dir,
      PROJECT_MANIFEST_DIR,
      PROJECT_MANIFEST_FILENAME
    )
    if (fs.existsSync(candidate)) return candidate
    if (fs.existsSync(path.join(dir, '.git'))) return null
    const parent = path.dirname(dir)
    if (parent === dir) return null
    dir = parent
  }
}

function formatZodError(error: z.ZodError): string {
  return error.issues
    .map((issue) => {
      const field = issue.path.length > 0 ? issue.path.join('.') : 'manifest'
      return `${field}: ${issue.message}`
    })
    .join('; ')
}

/**
 * Find, read and validate `.876/project.json` walking up from `cwd`.
 * Returns a discriminated result so callers treat missing or invalid manifests
 * as explicit errors rather than silent fallbacks.
 */
export function readProjectManifest(
  cwd: string = process.cwd()
): ProjectManifestResult {
  const manifestPath = findProjectManifestPath(cwd)
  if (!manifestPath) return { status: 'missing' }
  const repoRoot = path.dirname(path.dirname(manifestPath))
  let rawText: string
  try {
    rawText = fs.readFileSync(manifestPath, 'utf8')
  } catch (error) {
    return {
      status: 'invalid',
      path: manifestPath,
      repoRoot,
      error: error instanceof Error ? error.message : String(error),
    }
  }
  let parsedJson: unknown
  try {
    parsedJson = JSON.parse(rawText)
  } catch (error) {
    return {
      status: 'invalid',
      path: manifestPath,
      repoRoot,
      error: `invalid JSON: ${error instanceof Error ? error.message : String(error)}`,
    }
  }
  const validated = projectManifestSchema.safeParse(parsedJson)
  if (!validated.success) {
    return {
      status: 'invalid',
      path: manifestPath,
      repoRoot,
      error: formatZodError(validated.error),
    }
  }
  return {
    status: 'ok',
    path: manifestPath,
    repoRoot,
    manifest: validated.data,
  }
}

/** Maps a local `.876/project.json` check to the guidance `repoContract` input. */
export function repoContractFromManifest(
  result: ProjectManifestResult
): 'current' | 'missing' | 'stale' {
  switch (result.status) {
    case 'ok':
      return 'current'
    case 'missing':
      return 'missing'
    case 'invalid':
      return 'stale'
  }
}
