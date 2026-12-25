import { readFile, rename, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'
import type { HostEnvironment } from '../env.js'
import { isValidModelToken } from '../model-token.js'
import {
  ACCOUNT_CONFIG_VARIABLES,
  assertNoSecretText,
  checkSecretLookingEnv,
  readAccountsConfig,
  writeAccountsConfig,
  type LocalInstanceEntry,
} from './accounts.js'

/** Local launch presets from legacy installations. */
export function legacyProfilesPath(env: HostEnvironment): string {
  return join(env.homeDir, '.876', 'profiles.json')
}

const legacyProfileSchema = z.looseObject({
  harness: z.string().min(1),
  account: z.string().trim().min(1).optional(),
  model: z.string().trim().min(1),
  effort: z.string().trim().min(1).optional(),
  env: z.record(z.string().min(1), z.string()).optional(),
  /** Path of an env file (mode 0600) holding the profile's secrets. */
  envFile: z.string().trim().min(1).optional(),
  access: z.enum(['standard', 'trusted']).optional(),
  rootSandbox: z.boolean().optional(),
  args: z.array(z.string()).optional(),
  minMemoryMb: z.number().int().positive().optional(),
  authCheck: z.array(z.string()).optional(),
  maxRuntimeMs: z.number().int().positive().optional(),
  runtime: z.enum(['process', 't3', 'rex']).optional(),
  environmentUrl: z.string().trim().url().optional(),
  providerInstanceId: z.string().trim().min(1).optional(),
  workspaceStrategy: z
    .enum(['worktree', 'existing_worktree', 'root'])
    .optional(),
})
const legacyProfilesSchema = z.object({
  profiles: z.record(z.string().min(1), legacyProfileSchema).default({}),
})

const launchProfileSchema = legacyProfileSchema.pick({
  harness: true,
  model: true,
  effort: true,
  account: true,
})
const profileIndexSchema = z.object({
  profiles: z.record(z.string(), z.unknown()),
})

/**
 * The env names in a profile whose values look like secrets. Profiles name
 * secrets by env file (`envFile`) or variable, never by value.
 */
export function profileSecretKeys(profile: unknown): string[] {
  const env = z
    .object({ env: z.record(z.string(), z.string()).optional() })
    .safeParse(profile)
  if (!env.success || !env.data.env) return []
  return Object.entries(env.data.env)
    .filter(([key, value]) => checkSecretLookingEnv({ [key]: value }).length)
    .map(([key]) => key)
}

const secretProblem = (keys: string[]) =>
  `holds a secret value in env ${keys.join(', ')}. Move it to an env file (chmod 600) and reference it with "envFile" in ~/.876/profiles.json, then rotate the exposed key.`
const secretRefusal = (name: string, keys: string[]) =>
  `Launch profile ${name} ${secretProblem(keys)}`

/** Every launch profile that holds a literal secret, for doctor. */
export async function findProfileSecrets(
  env: HostEnvironment
): Promise<{ name: string; error: string }[]> {
  try {
    const index = profileIndexSchema.parse(
      JSON.parse(await readFile(legacyProfilesPath(env), 'utf8'))
    )
    return Object.entries(index.profiles).flatMap(([name, value]) => {
      const keys = profileSecretKeys(value)
      return keys.length ? [{ name, error: secretProblem(keys) }] : []
    })
  } catch {
    return []
  }
}

/**
 * Read only the selected preset's launch selectors. Authorization, environment,
 * account installation and workspace policy remain with the normal launch path.
 */
export async function readLegacyLaunchProfile(
  env: HostEnvironment,
  name: string
): Promise<
  | {
      ok: true
      profile: z.infer<typeof launchProfileSchema>
      /** Set when env names a secret. The value is never returned or used. */
      warning?: string
    }
  | { ok: false; error: string }
> {
  let contents: unknown
  try {
    contents = JSON.parse(await readFile(legacyProfilesPath(env), 'utf8'))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return {
        ok: false,
        error: 'No launch profiles file found at ~/.876/profiles.json.',
      }
    }
    return {
      ok: false,
      error: 'Could not read launch profiles from ~/.876/profiles.json.',
    }
  }
  const index = profileIndexSchema.safeParse(contents)
  if (!index.success)
    return {
      ok: false,
      error: 'Invalid launch profiles file at ~/.876/profiles.json.',
    }
  if (!Object.hasOwn(index.data.profiles, name))
    return {
      ok: false,
      error: 'Unknown launch profile; check ~/.876/profiles.json.',
    }
  const secrets = profileSecretKeys(index.data.profiles[name])
  const result = launchProfileSchema.safeParse(index.data.profiles[name])
  if (
    !result.success ||
    !result.data.harness.trim() ||
    !isValidModelToken(result.data.model)
  )
    return { ok: false, error: 'The selected launch profile is invalid.' }
  const { harness, model, effort, account } = result.data
  const warning = secrets.length
    ? `Launch profile ${name} names ${secrets.join(', ')} in env. That value is not used. The launch uses harness, model, effort and account.`
    : undefined
  return {
    ok: true,
    profile: { harness: harness.trim(), model, effort, account },
    ...(warning ? { warning } : {}),
  }
}

/** Every launch profile's harness and model, skipping entries that do not parse. */
export async function listLaunchProfileModels(
  env: HostEnvironment
): Promise<{ name: string; harness: string; model: string }[]> {
  try {
    const index = profileIndexSchema.parse(
      JSON.parse(await readFile(legacyProfilesPath(env), 'utf8'))
    )
    return Object.entries(index.profiles).flatMap(([name, value]) => {
      const parsed = launchProfileSchema.safeParse(value)
      return parsed.success
        ? [
            {
              name,
              harness: parsed.data.harness.trim(),
              model: parsed.data.model,
            },
          ]
        : []
    })
  } catch {
    return []
  }
}

export async function importProfiles(
  env: HostEnvironment,
  dryRun = false
): Promise<string[]> {
  const path = legacyProfilesPath(env)
  try {
    await stat(path)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT')
      return ['No profiles to import.']
    throw error
  }
  const profiles = legacyProfilesSchema.parse(
    JSON.parse(await readFile(path, 'utf8'))
  )
  const config = await readAccountsConfig(env.homeDir)
  const lines: string[] = []
  for (const [name, profile] of Object.entries(profiles.profiles)) {
    const secrets = profileSecretKeys(profile)
    if (secrets.length) throw new Error(secretRefusal(name, secrets))
    if (profile.envFile) assertNoSecretText('envFile', profile.envFile)
    const variable = ACCOUNT_CONFIG_VARIABLES[profile.harness]
    const location = variable && profile.env?.[variable]
    const instances = Object.values(config.instances)
    let instance =
      instances.find(
        (item) =>
          item.harness === profile.harness &&
          profile.account &&
          (item.id === profile.account || item.accountKey === profile.account)
      ) ??
      instances.find(
        (item) =>
          item.harness === profile.harness &&
          location &&
          (item.env?.[variable!] === location || item.configDir === location)
      )
    const created = !instance
    if (!instance) {
      if (config.instances[name])
        throw new Error(
          `Cannot import profile "${name}": instance id already exists.`
        )
      instance = {
        id: name,
        harness: profile.harness,
        accountKey: profile.account ?? name,
      }
    }
    const {
      env: profileEnv,
      envFile,
      access,
      rootSandbox,
      args,
      minMemoryMb,
      authCheck,
      maxRuntimeMs,
      runtime,
      environmentUrl,
      providerInstanceId,
      workspaceStrategy,
    } = profile
    const settings = {
      envFile,
      access,
      rootSandbox,
      args,
      minMemoryMb,
      authCheck,
      maxRuntimeMs,
      runtime,
      environmentUrl,
      providerInstanceId,
      workspaceStrategy,
    }
    const merged: LocalInstanceEntry = {
      ...Object.fromEntries(
        Object.entries(settings).filter(([, value]) => value !== undefined)
      ),
      ...instance,
      ...(profileEnv || instance.env
        ? { env: { ...profileEnv, ...instance.env } }
        : {}),
    }
    config.instances[instance.id] = merged
    lines.push(
      `${name} -> ${instance.id}${created ? ' (created)' : ''}: model=${profile.model} effort=${profile.effort ?? '(none)'}`
    )
  }
  if (!dryRun) {
    await writeAccountsConfig(env.homeDir, config)
    await rename(path, `${path}.migrated`)
  }
  return lines
}
