import {
  chmod,
  copyFile,
  mkdir,
  readlink,
  realpath,
  rename,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { isDeepStrictEqual } from 'node:util'

import {
  applyEdits,
  createScanner,
  findNodeAtLocation,
  modify,
  parse,
  parseTree,
  printParseErrorCode,
  type ParseError,
} from 'jsonc-parser'

/** A config file of a tool that is not rewritten, because it does not parse. */
export class ConfigSyntaxError extends Error {
  constructor(
    readonly line: number,
    detail: string
  ) {
    super(`syntax error (${detail})`)
  }
}

/**
 * A JSON config with the comments and trailing commas its tools allow. Any
 * other fault throws: the parser would repair it and lose what it skipped.
 */
export function parseJsonConfig(text: string): Record<string, unknown> {
  const errors: ParseError[] = []
  // A byte order mark keeps its place, so that offsets stay those of the file.
  const value: unknown = parse(text.replace(/^\uFEFF/, ' '), errors, {
    allowTrailingComma: true,
  })
  const [first] = errors
  if (first)
    throw new ConfigSyntaxError(
      text.slice(0, first.offset).split('\n').length,
      printParseErrorCode(first.error)
    )
  if (typeof value !== 'object' || value === null || Array.isArray(value))
    throw new ConfigSyntaxError(1, 'not a JSON object')
  return value as Record<string, unknown>
}

type JsonPath = (string | number)[]

const FORMAT = { formattingOptions: { insertSpaces: true, tabSize: 2 } }

const setJson = (text: string, path: JsonPath, value: unknown) =>
  applyEdits(text, modify(text, path, value, FORMAT))

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** The offset of a comma that follows `offset`, past spaces and comments. */
function commaAfter(text: string, offset: number): number | undefined {
  const scanner = createScanner(text, true)
  scanner.setPosition(offset)
  scanner.scan()
  const at = scanner.getTokenOffset()
  return text[at] === ',' ? at : undefined
}

const end = (node: { offset: number; length: number }) =>
  node.offset + node.length

/**
 * Removes one property or list item and its comma, and nothing else. `modify`
 * of jsonc-parser writes `[12]` for `[1,2]` without its last item.
 */
function removeJson(text: string, path: JsonPath): string {
  const value = findNodeAtLocation(parseTree(text)!, path)!
  const node = value.parent?.type === 'property' ? value.parent : value
  const siblings = node.parent!.children!
  const previous = siblings[siblings.indexOf(node) - 1]
  const comma =
    commaAfter(text, end(node)) ?? (previous && commaAfter(text, end(previous)))

  const cuts: [from: number, to: number][] = [[node.offset, end(node)]]
  if (comma !== undefined) cuts.push([comma, comma + 1])
  // Later first, so that the offsets of the other cut still hold.
  let result = text
  for (const [from, to] of cuts.sort((a, b) => b[0] - a[0]))
    result = result.slice(0, from) + result.slice(to)

  // A line left blank by the removal goes with it.
  const shift = comma !== undefined && comma < node.offset ? 1 : 0
  const start = node.offset - shift
  const before = /\r?\n[ \t]*$/.exec(result.slice(0, start))
  const rest = /^[ \t]*(?=\r?\n)/.exec(result.slice(start))
  return before && rest
    ? result.slice(0, before.index) + result.slice(start + rest[0].length)
    : result
}

/**
 * Turns the value at `path` from `current` into `next`, editing only what
 * differs: comments and layout elsewhere stay, and equal values change no byte.
 */
export function patchJson(
  text: string,
  path: JsonPath,
  current: unknown,
  next: unknown
): string {
  if (isDeepStrictEqual(current, next)) return text
  if (next === undefined) return removeJson(text, path)

  if (isObject(current) && isObject(next)) {
    const keys = new Set([...Object.keys(current), ...Object.keys(next)])
    return [...keys].reduce(
      (result, key) =>
        patchJson(result, [...path, key], current[key], next[key]),
      text
    )
  }

  if (Array.isArray(current) && Array.isArray(next)) {
    let result = text
    for (let index = current.length - 1; index >= next.length; index--)
      result = removeJson(result, [...path, index])
    return next.reduce<string>(
      (patched, value, index) =>
        index < current.length
          ? patchJson(patched, [...path, index], current[index], value)
          : setJson(patched, [...path, index], value),
      result
    )
  }

  return setJson(text, path, next)
}

const BACKUPS = 5

const backupPath = (path: string, age: number) =>
  age === 1 ? `${path}.876-backup` : `${path}.876-backup.${age}`

const ignoreMissing = (error: NodeJS.ErrnoException) => {
  if (error.code !== 'ENOENT') throw error
  return undefined
}

/** The file a path names, through a link whose target may not exist yet. */
async function linkTarget(path: string): Promise<string> {
  try {
    return await realpath(path)
  } catch (error) {
    ignoreMissing(error as NodeJS.ErrnoException)
    const link = await readlink(path).catch(ignoreMissing)
    return link === undefined ? path : resolve(dirname(path), link)
  }
}

/**
 * Replaces a config file of a person in one step. The present file is kept as
 * `.876-backup` (the four before it as `.876-backup.2` to `.5`), and the new
 * one keeps its rights and any link that leads to it.
 */
export async function replaceConfigFile(
  path: string,
  text: string
): Promise<void> {
  const target = await linkTarget(path)
  await mkdir(dirname(target), { recursive: true })
  const info = await stat(target).catch(ignoreMissing)
  const mode = info && info.mode & 0o7777

  if (mode !== undefined) {
    for (let age = BACKUPS; age > 1; age--)
      await rename(backupPath(path, age - 1), backupPath(path, age)).catch(
        ignoreMissing
      )
    await copyFile(target, backupPath(path, 1))
  }

  const staged = `${target}.${process.pid}.tmp`
  try {
    await writeFile(staged, text, { encoding: 'utf8', mode })
    // The mode above is cut by the umask.
    if (mode !== undefined) await chmod(staged, mode)
    await rename(staged, target)
  } finally {
    await rm(staged, { force: true })
  }
}
