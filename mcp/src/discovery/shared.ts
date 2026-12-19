import { readdir, readFile, realpath, stat } from 'node:fs/promises'
import { join, relative, resolve } from 'node:path'
import {
  contractEntityKey,
  type ContractEntityKind,
  type DocsContractEntity,
} from '@876/projects/contracts'
import {
  fingerprintJsonContract,
  type FingerprintType,
} from '@876/projects/fingerprints'

export const DISCOVERY_IGNORED_DIRS = new Set([
  'node_modules',
  '.git',
  '.next',
  '.turbo',
  'dist',
  'build',
  'coverage',
  'generated',
  '__mocks__',
  '__tests__',
  '__fixtures__',
])
export const MAX_DISCOVERY_FILES = 4000
export const MAX_DISCOVERY_FILE_BYTES = 512 * 1024
export const MAX_TYPE_TEXT = 2000
export const MAX_SIGNATURE_TEXT = 4000

const TEST_FILE = /\.(?:test|spec)\.[cm]?[jt]sx?$|\.d\.ts$/

/** Repository-relative POSIX path. */
export function repoPath(root: string, absolute: string): string {
  return relative(root, absolute).split('\\').join('/') || '.'
}

export function joinRepoPath(container: string, path: string): string {
  return container === '.' ? path : `${container}/${path}`
}

export function bound(text: string, max: number): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat
}

/** Source files under a directory, skipping build output, tests and fixtures. */
export async function listSourceFiles(
  root: string,
  directory: string,
  match: (path: string) => boolean = (path) =>
    /\.[cm]?[jt]sx?$/.test(path) && !TEST_FILE.test(path)
): Promise<string[]> {
  const out: string[] = []
  const base = resolve(root, directory)
  async function walk(dir: string, depth: number) {
    if (depth > 12 || out.length >= MAX_DISCOVERY_FILES) return
    let entries
    try {
      entries = await readdir(dir, { withFileTypes: true })
    } catch {
      return
    }
    entries.sort((a, b) => a.name.localeCompare(b.name))
    for (const entry of entries) {
      if (out.length >= MAX_DISCOVERY_FILES) return
      if (entry.isSymbolicLink()) continue
      const full = join(dir, entry.name)
      if (entry.isDirectory()) {
        if (!DISCOVERY_IGNORED_DIRS.has(entry.name)) await walk(full, depth + 1)
      } else if (entry.isFile()) {
        const path = repoPath(root, full)
        if (match(path)) out.push(path)
      }
    }
  }
  await walk(base, 0)
  return out
}

export async function readSource(
  root: string,
  path: string
): Promise<string | null> {
  try {
    const full = resolve(root, path)
    const info = await stat(full)
    if (!info.isFile() || info.size > MAX_DISCOVERY_FILE_BYTES) return null
    return await readFile(full, 'utf8')
  } catch {
    return null
  }
}

export async function resolveRoot(directory: string): Promise<string> {
  return realpath(directory)
}

export function fingerprint(type: FingerprintType, value: unknown): string {
  return fingerprintJsonContract(type, value).fingerprint
}

export function contractEntity(input: {
  kind: ContractEntityKind
  container: string
  name: string
  adapter: string
  symbol: DocsContractEntity['symbol']
  fingerprintType: FingerprintType
  details: Record<string, unknown>
  parentKey?: string | null
  relations?: DocsContractEntity['relations']
  title?: string
}): DocsContractEntity {
  return {
    key: contractEntityKey(input.kind, input.container, input.name),
    kind: input.kind,
    name: bound(input.title ?? input.name, 500),
    adapter: input.adapter,
    container: input.container,
    symbol: input.symbol,
    fingerprint: fingerprint(input.fingerprintType, {
      kind: input.kind,
      name: input.name,
      details: input.details,
    }),
    fingerprintType: input.fingerprintType,
    ...(input.parentKey ? { parentKey: input.parentKey } : {}),
    ...(input.relations?.length ? { relations: input.relations } : {}),
    details: input.details,
  }
}

/** Path shape for matching an SDK request against an endpoint: params become `{}`. */
export function normalizeRoutePath(path: string): string {
  const clean = path
    .split('?')[0]!
    .replace(/\$\{[^}]*\}/g, '{}')
    .replace(/\[\[?\.{3}[^\]]+\]\]?/g, '{}')
    .replace(/\[[^\]]+\]/g, '{}')
    .replace(/\{[^}]*\}/g, '{}')
    .replace(/:[A-Za-z_]\w*\??/g, '{}')
    .replace(/\/+/g, '/')
  const trimmed = clean.length > 1 ? clean.replace(/\/$/, '') : clean
  return trimmed.startsWith('/') ? trimmed : `/${trimmed}`
}

const SCOPE_SEGMENTS = new Set([
  'organizations',
  'orgs',
  'tenants',
  'workspaces',
  'accounts',
])

/**
 * The resource an endpoint belongs to: the first static segment after the
 * version and `api`, skipping tenant scope pairs such as
 * `organizations/:organizationId` when another static segment follows.
 */
export function resourceSegment(path: string): string {
  const segments = path
    .split('/')
    .filter(Boolean)
    .filter((segment) => !/^v\d+$/.test(segment) && segment !== 'api')
  const isParam = (segment: string) => /^[:{[]/.test(segment)
  let index = 0
  while (
    index + 2 < segments.length &&
    SCOPE_SEGMENTS.has(segments[index]!) &&
    isParam(segments[index + 1]!) &&
    segments.slice(index + 2).some((segment) => !isParam(segment))
  )
    index += 2
  return segments.slice(index).find((segment) => !isParam(segment)) ?? 'root'
}

export function apiResourceKey(container: string, resource: string): string {
  return `api-resource:${container === '.' ? '.' : container}/${resource}`
}
