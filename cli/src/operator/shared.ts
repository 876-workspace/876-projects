import { parseArgs } from 'node:util'

import type { DelegationApi } from '../daemon/delegations.js'
import { resolveDelegationApi } from '../daemon/delegations.js'

export type OperatorOut = { log(message: string): void }

/** What every operator command needs; `api` is injected by tests. */
export type OperatorContext = {
  homeDir: string
  out: OperatorOut
  api?: DelegationApi | null
  env?: NodeJS.ProcessEnv
  fetch?: typeof fetch
}

export type OptionSpec = Record<
  string,
  { type: 'string' | 'boolean'; multiple?: boolean }
>

/** Thrown for bad arguments; the command prints the message and exits 2. */
export class OperatorUsageError extends Error {}

export type ParsedOptions = {
  values: Record<string, string | boolean | string[] | undefined>
  positionals: string[]
}

export function parseOptions(
  args: string[],
  options: OptionSpec
): ParsedOptions {
  try {
    const { values, positionals } = parseArgs({
      args,
      options: { ...options, json: { type: 'boolean' } },
      allowPositionals: true,
      strict: true,
    })
    return { values, positionals }
  } catch (error) {
    throw new OperatorUsageError(
      error instanceof Error ? error.message : String(error)
    )
  }
}

export function stringOption(
  parsed: ParsedOptions,
  name: string
): string | undefined {
  const value = parsed.values[name]
  return typeof value === 'string' ? value : undefined
}

export function listOption(parsed: ParsedOptions, name: string): string[] {
  const value = parsed.values[name]
  return Array.isArray(value) ? value : typeof value === 'string' ? [value] : []
}

export function flagOption(parsed: ParsedOptions, name: string): boolean {
  return parsed.values[name] === true
}

export function booleanValue(name: string, raw: string): boolean {
  if (raw === 'true') return true
  if (raw === 'false') return false
  throw new OperatorUsageError(`--${name} must be true or false`)
}

export function enumValue<T extends string>(
  name: string,
  raw: string,
  allowed: readonly T[]
): T {
  if ((allowed as readonly string[]).includes(raw)) return raw as T
  throw new OperatorUsageError(
    `--${name} must be one of: ${allowed.join(', ')}`
  )
}

/** `null` clears a nullable field; anything else is the value. */
export function nullableString(raw: string): string | null {
  return raw === 'null' ? null : raw
}

export function requireOption(parsed: ParsedOptions, name: string): string {
  const value = stringOption(parsed, name)
  if (!value) throw new OperatorUsageError(`--${name} is required`)
  return value
}

export function requirePositional(
  parsed: ParsedOptions,
  index: number,
  label: string
): string {
  const value = parsed.positionals[index]
  if (!value) throw new OperatorUsageError(`<${label}> is required`)
  return value
}

export function parseJsonOption(name: string, raw: string): unknown {
  try {
    return JSON.parse(raw)
  } catch {
    throw new OperatorUsageError(`--${name} must be valid JSON`)
  }
}

/** Splits `key=value` pairs from a repeatable option. */
export function pairs(name: string, raws: string[]): Array<[string, string]> {
  return raws.map((raw) => {
    const at = raw.indexOf('=')
    if (at <= 0 || at === raw.length - 1) {
      throw new OperatorUsageError(`--${name} takes key=value, got "${raw}"`)
    }
    return [raw.slice(0, at), raw.slice(at + 1)]
  })
}

export function splitList(raws: string[]): string[] {
  return raws
    .flatMap((raw) => raw.split(','))
    .map((item) => item.trim())
    .filter(Boolean)
}

/**
 * Destructive commands print what would change and exit 2 unless `--yes` is
 * given. Returns the exit code to stop with, or null to proceed.
 */
export function confirmGuard(
  parsed: ParsedOptions,
  out: OperatorOut,
  command: string,
  change: string[]
): number | null {
  if (flagOption(parsed, 'yes')) return null
  out.log(`eight76 ${command} would change:`)
  for (const line of change) out.log(`  ${line}`)
  out.log('Nothing was changed. Run it again with --yes to apply.')
  return 2
}

/** Credentials as the plans command resolves them. */
export async function resolveApi(
  context: OperatorContext
): Promise<DelegationApi | null> {
  const api = context.api ?? (await resolveDelegationApi(context.homeDir))
  if (!api) context.out.log('not logged in to 876 Projects')
  return api
}

/** `--json` prints the SDK result; otherwise the lines are the summary. */
export function emit(
  out: OperatorOut,
  parsed: ParsedOptions,
  result: unknown,
  lines: string[]
): void {
  if (flagOption(parsed, 'json')) out.log(JSON.stringify(result, null, 2))
  else for (const line of lines) out.log(line)
}

type SdkResult<T> =
  | { data: T; error: null }
  | { data?: undefined | null; error: { message: string } }

/**
 * Runs one command body: parses options, resolves credentials, prints SDK
 * errors, and maps usage errors to exit 2.
 */
export async function runOperator(
  context: OperatorContext,
  args: string[],
  options: OptionSpec,
  body: (api: DelegationApi, parsed: ParsedOptions) => Promise<number>,
  guard?: (parsed: ParsedOptions) => number | null
): Promise<number> {
  try {
    const parsed = parseOptions(args, options)
    const stopped = guard?.(parsed) ?? null
    if (stopped !== null) return stopped
    const api = await resolveApi(context)
    if (!api) return 1
    return await body(api, parsed)
  } catch (error) {
    if (error instanceof OperatorUsageError) {
      context.out.log(error.message)
      return 2
    }
    throw error
  }
}

/** Unwraps an SDK result, printing the error message when it failed. */
export function unwrap<T>(out: OperatorOut, result: SdkResult<T>): T | null {
  if (result.error || result.data == null) {
    out.log(result.error?.message ?? 'The request returned no data')
    return null
  }
  return result.data
}
