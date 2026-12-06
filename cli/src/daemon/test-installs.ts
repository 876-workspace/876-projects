import type { HostEnvironment } from '../env.js'
import { writeAccountsConfig, type LocalInstanceEntry } from './accounts.js'

type InstallFixture = Omit<LocalInstanceEntry, 'id' | 'accountKey'> & {
  account?: string
  /** Launch fields that belong to the request, not the install; ignored. */
  model?: string
  effort?: string
}

/** Writes `accounts.json` with one install per entry; the key becomes the install id. */
export async function writeInstalls(
  host: Pick<HostEnvironment, 'homeDir'> | string,
  config: { profiles: Record<string, InstallFixture> }
): Promise<void> {
  const homeDir = typeof host === 'string' ? host : host.homeDir
  await writeAccountsConfig(homeDir, {
    accounts: {},
    instances: Object.fromEntries(
      Object.entries(config.profiles).map(([id, entry]) => {
        const { model: _model, effort: _effort, account, ...settings } = entry
        return [id, { ...settings, id, accountKey: account ?? id }]
      })
    ),
  })
}
