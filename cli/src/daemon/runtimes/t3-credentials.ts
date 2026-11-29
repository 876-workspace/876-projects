import { chmod, mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { z } from 'zod'

const t3CredentialsSchema = z.object({
  environments: z
    .record(
      z.string(),
      z.object({
        accessToken: z.string().min(1),
        /** Unix seconds; T3 tokens live 30 days and cannot be refreshed. */
        expiresAt: z.number(),
        scope: z.string().optional(),
      })
    )
    .default({}),
})
type T3Credentials = z.infer<typeof t3CredentialsSchema>

/** `https://host:3773/` and `https://host:3773` name one environment. */
export function normalizeT3Url(url: string): string {
  return url.trim().replace(/\/+$/, '')
}

export function getT3CredentialsPath(homeDir: string): string {
  return join(homeDir, '.876', 't3-credentials.json')
}

async function readAll(homeDir: string): Promise<T3Credentials> {
  try {
    return t3CredentialsSchema.parse(
      JSON.parse(await readFile(getT3CredentialsPath(homeDir), 'utf8'))
    )
  } catch {
    return { environments: {} }
  }
}

/** The stored token for an environment, or null when missing or expired. */
export async function readT3Token(
  homeDir: string,
  environmentUrl: string,
  nowSeconds: number = Math.floor(Date.now() / 1000)
): Promise<string | null> {
  const entry = (await readAll(homeDir)).environments[
    normalizeT3Url(environmentUrl)
  ]
  return entry && entry.expiresAt > nowSeconds ? entry.accessToken : null
}

export async function writeT3Token(
  homeDir: string,
  environmentUrl: string,
  entry: { accessToken: string; expiresAt: number; scope?: string }
): Promise<void> {
  const file = getT3CredentialsPath(homeDir)
  const all = await readAll(homeDir)
  all.environments[normalizeT3Url(environmentUrl)] = entry
  await mkdir(dirname(file), { recursive: true, mode: 0o700 })
  await writeFile(file, JSON.stringify(all, null, 2) + '\n', { mode: 0o600 })
  await chmod(file, 0o600).catch(() => {})
}

/** Normalized URLs for local T3 environments with a non-expired credential. */
export async function listT3Environments(
  homeDir: string,
  nowSeconds: number = Math.floor(Date.now() / 1000)
): Promise<string[]> {
  const all = await readAll(homeDir)
  return Object.entries(all.environments)
    .filter(
      ([, entry]) => Boolean(entry?.accessToken) && entry.expiresAt > nowSeconds
    )
    .map(([url]) => normalizeT3Url(url))
}
