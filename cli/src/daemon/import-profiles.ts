import { rename, stat } from 'node:fs/promises'
import type { HostEnvironment } from '../env.js'
import {
  ACCOUNT_CONFIG_VARIABLES,
  readAccountsConfig,
  writeAccountsConfig,
  type LocalInstanceEntry,
} from './accounts.js'
import { getProfilesConfigPath, readProfilesConfig } from './profiles.js'

export async function importProfiles(
  env: HostEnvironment,
  dryRun = false
): Promise<string[]> {
  const path = getProfilesConfigPath(env)
  try {
    await stat(path)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT')
      return ['No profiles to import.']
    throw error
  }
  const profiles = await readProfilesConfig(env)
  const config = await readAccountsConfig(env.homeDir)
  const lines: string[] = []
  for (const [name, profile] of Object.entries(profiles.profiles)) {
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
