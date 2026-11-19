import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { runScopedTempPrefix } from './run-temp.js'

export type ChangesetBump = 'patch' | 'minor'

export type ChangesetFileEntry = {
  /** File name inside `.changeset/`, e.g. `polite-owls-fly.md`. */
  file: string
  /** Repository-relative path, e.g. `.changeset/polite-owls-fly.md`. */
  filePath: string
  /** Package name -> bump mapping from the YAML front matter. */
  packages: Record<string, ChangesetBump>
  /** Trimmed markdown body after the front matter. */
  summary: string
  /** Exact raw file contents as read from disk. */
  raw: string
}

export type PackageChangesetEntry = {
  file: string
  filePath: string
  packageName: string
  bump: ChangesetBump
  summary: string
}

function unquotePackageName(raw: string): string {
  const trimmed = raw.trim()
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1)
  }
  return trimmed
}

/**
 * Parses one `.changeset/*.md` file without relying on `@changesets/*`.
 * Only `patch` and `minor` bumps are valid under v0 rules.
 */
export function parseChangesetMarkdown(
  raw: string,
  file: string,
  filePath: string = `.changeset/${file}`
): ChangesetFileEntry {
  const normalized = raw.replace(/^\uFEFF/, '')
  const lines = normalized.split(/\r?\n/)
  const firstNonEmpty = lines.findIndex((line) => line.trim().length > 0)
  if (firstNonEmpty === -1 || lines[firstNonEmpty]?.trim() !== '---') {
    throw new Error(`Invalid changeset ${file}: missing opening front matter delimiter (---).`)
  }

  let endIndex = -1
  for (let i = firstNonEmpty + 1; i < lines.length; i++) {
    if (lines[i]?.trim() === '---') {
      endIndex = i
      break
    }
  }
  if (endIndex === -1) {
    throw new Error(`Invalid changeset ${file}: missing closing front matter delimiter (---).`)
  }

  const packages: Record<string, ChangesetBump> = {}
  for (let i = firstNonEmpty + 1; i < endIndex; i++) {
    const line = lines[i]!.trim()
    if (!line || line.startsWith('#')) continue
    const colonIndex = line.lastIndexOf(':')
    if (colonIndex <= 0) {
      throw new Error(`Invalid changeset ${file}: malformed front matter line "${line}".`)
    }
    const pkg = unquotePackageName(line.slice(0, colonIndex))
    const bump = line.slice(colonIndex + 1).trim()
    if (!pkg) {
      throw new Error(`Invalid changeset ${file}: empty package name in front matter.`)
    }
    if (bump !== 'patch' && bump !== 'minor') {
      throw new Error(
        `Invalid changeset ${file}: unsupported bump "${bump}" for ${pkg} (only patch and minor are allowed in v0).`
      )
    }
    packages[pkg] = bump
  }

  const summary = lines
    .slice(endIndex + 1)
    .join('\n')
    .trim()

  return { file, filePath, packages, summary, raw }
}

/** Formats a changeset front matter + summary body. */
export function formatChangesetMarkdown(
  packages: Record<string, ChangesetBump>,
  summary: string
): string {
  const frontMatter = Object.entries(packages)
    .map(([pkg, bump]) => `${JSON.stringify(pkg)}: ${bump}`)
    .join('\n')
  const trimmed = summary.trim()
  return trimmed
    ? `---\n${frontMatter}\n---\n\n${trimmed}\n`
    : `---\n${frontMatter}\n---\n`
}

/** Reads and parses all `.changeset/*.md` files (excluding `README.md`) in `repoRoot`. */
export function readChangesets(repoRoot: string): ChangesetFileEntry[] {
  const dir = path.join(repoRoot, '.changeset')
  if (!fs.existsSync(dir)) return []

  const names = fs
    .readdirSync(dir, { withFileTypes: true })
    .filter(
      (entry) =>
        entry.isFile() &&
        entry.name.endsWith('.md') &&
        entry.name.toLowerCase() !== 'readme.md'
    )
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b))

  return names.map((file) => {
    const fullPath = path.join(dir, file)
    const raw = fs.readFileSync(fullPath, 'utf8')
    return parseChangesetMarkdown(raw, file, `.changeset/${file}`)
  })
}

/** Groups parsed changeset entries by package name. */
export function changesetsByPackage(
  entries: readonly ChangesetFileEntry[]
): Map<string, PackageChangesetEntry[]> {
  const byPkg = new Map<string, PackageChangesetEntry[]>()
  for (const entry of entries) {
    for (const [packageName, bump] of Object.entries(entry.packages)) {
      const list = byPkg.get(packageName) ?? []
      list.push({
        file: entry.file,
        filePath: entry.filePath,
        packageName,
        bump,
        summary: entry.summary,
      })
      byPkg.set(packageName, list)
    }
  }
  return byPkg
}

export type ChangesetIsolation = {
  tempDir: string
  movedCount: number
  splitCount: number
  /**
   * Restores moved and split changeset files.
   * On failure (`succeeded = false`), restores exact original contents for split files too.
   * On success (`succeeded = true`), restores moved files and the unchosen part of split files.
   */
  restore: (succeeded: boolean) => void
}

/**
 * Isolates `.changeset/*.md` files so `pnpm changeset version` only versions `chosenPackages`.
 * Unrelated changesets are moved to a temp dir; multi-package changesets are split so
 * only the chosen packages remain in `.changeset/` while unchosen packages wait in the temp dir.
 */
export function isolateChangesetsForPackages(
  repoRoot: string,
  chosenPackages: ReadonlySet<string>,
  env: Record<string, string | undefined> = process.env
): ChangesetIsolation {
  const changesetDir = path.join(repoRoot, '.changeset')
  const entries = readChangesets(repoRoot)
  const tempDir = fs.mkdtempSync(
    path.join(os.tmpdir(), runScopedTempPrefix('changesets', env))
  )

  const moved: Array<{ file: string; originalPath: string; tempPath: string; originalRaw: string }> = []
  const split: Array<{
    file: string
    originalPath: string
    tempPath: string
    originalRaw: string
    unchosenRaw: string
  }> = []

  for (const entry of entries) {
    const originalPath = path.join(changesetDir, entry.file)
    const tempPath = path.join(tempDir, entry.file)

    const chosenPart: Record<string, ChangesetBump> = {}
    const unchosenPart: Record<string, ChangesetBump> = {}

    for (const [pkg, bump] of Object.entries(entry.packages)) {
      if (chosenPackages.has(pkg)) chosenPart[pkg] = bump
      else unchosenPart[pkg] = bump
    }

    const chosenKeys = Object.keys(chosenPart)
    const unchosenKeys = Object.keys(unchosenPart)

    if (chosenKeys.length === 0) {
      fs.renameSync(originalPath, tempPath)
      moved.push({ file: entry.file, originalPath, tempPath, originalRaw: entry.raw })
    } else if (unchosenKeys.length > 0) {
      const unchosenRaw = formatChangesetMarkdown(unchosenPart, entry.summary)
      const chosenRaw = formatChangesetMarkdown(chosenPart, entry.summary)
      fs.writeFileSync(tempPath, unchosenRaw, 'utf8')
      fs.writeFileSync(originalPath, chosenRaw, 'utf8')
      split.push({
        file: entry.file,
        originalPath,
        tempPath,
        originalRaw: entry.raw,
        unchosenRaw,
      })
    }
  }

  let restored = false
  return {
    tempDir,
    movedCount: moved.length,
    splitCount: split.length,
    restore(succeeded: boolean) {
      if (restored) return
      restored = true
      try {
        for (const item of moved) {
          if (fs.existsSync(item.tempPath)) {
            fs.mkdirSync(path.dirname(item.originalPath), { recursive: true })
            try {
              fs.renameSync(item.tempPath, item.originalPath)
            } catch {
              fs.writeFileSync(item.originalPath, item.originalRaw, 'utf8')
              fs.rmSync(item.tempPath, { force: true })
            }
          } else if (!fs.existsSync(item.originalPath)) {
            fs.writeFileSync(item.originalPath, item.originalRaw, 'utf8')
          }
        }
        for (const item of split) {
          fs.mkdirSync(path.dirname(item.originalPath), { recursive: true })
          if (succeeded) {
            // Chosen part was consumed by `changeset version`; restore unchosen packages.
            fs.writeFileSync(item.originalPath, item.unchosenRaw, 'utf8')
          } else {
            // Failure: restore exact original file bytes.
            fs.writeFileSync(item.originalPath, item.originalRaw, 'utf8')
          }
          fs.rmSync(item.tempPath, { force: true })
        }
      } finally {
        fs.rmSync(tempDir, { recursive: true, force: true })
      }
    },
  }
}
