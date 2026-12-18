import type { ProjectsProviders } from '@876/projects/providers'
import { ProviderConfigurationError } from '../configuration/providers.js'
import type { ProjectsError } from '../http/errors.js'

type ProviderMap = ProjectsProviders<ProjectsError>
type Key = keyof ProviderMap

/**
 * The one server-side entry a hosted installation may supply. The operator
 * installs this exact package next to the tagged release; the bundle never
 * contains it, and nothing in this repository imports its source.
 */
export const HOSTED_PROVIDER_PACKAGE = '@876/projects-provider-876'

export type HostedProviderLoader = (specifier: string) => Promise<unknown>

// A literal specifier lets Workers builds bundle the package, which Wrangler
// resolves through the alias in wrangler.jsonc. The Node build keeps it
// external (tsup.config.ts) and loads it from the release's node_modules.
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore The private package is installed beside a hosted release only.
const importPackage: HostedProviderLoader = () =>
  import('@876/projects-provider-876')

/**
 * Load the installed provider package and return the selected capabilities.
 * A missing package, an incompatible export shape and the package's own
 * configuration validation each stop startup with a ProviderConfigurationError.
 */
export async function loadHostedProviders(
  selected: readonly Key[],
  load: HostedProviderLoader = importPackage
): Promise<Partial<ProviderMap>> {
  let entry: unknown
  try {
    entry = await load(HOSTED_PROVIDER_PACKAGE)
  } catch (error) {
    if (isMissingPackage(error))
      throw new ProviderConfigurationError(
        selected.map(
          (key) =>
            `${key} provider "876" is unavailable: ${HOSTED_PROVIDER_PACKAGE} is not installed. Install the exact provider package for this release or select local (or s3 for storage).`
        )
      )
    throw error
  }
  const create = compatibleEntry(entry)
  let created: unknown
  try {
    created = create(selected)
  } catch (error) {
    throw new ProviderConfigurationError([
      `${HOSTED_PROVIDER_PACKAGE} rejected its configuration: ${error instanceof Error ? error.message : String(error)}`,
    ])
  }
  if (!created || typeof created !== 'object')
    throw incompatible('createHostedProviders returned no providers')
  const hosted: Partial<ProviderMap> = {}
  for (const key of selected) {
    const provider = (created as Record<string, unknown>)[key]
    if (!provider || typeof provider !== 'object')
      throw incompatible(`it does not provide the ${key} capability`)
    ;(hosted as Record<string, unknown>)[key] = provider
  }
  return hosted
}

function compatibleEntry(
  entry: unknown
): (selected: readonly Key[]) => unknown {
  const candidate = entry as {
    hostedProvidersInstalled?: unknown
    createHostedProviders?: unknown
  } | null
  if (
    !candidate ||
    candidate.hostedProvidersInstalled !== true ||
    typeof candidate.createHostedProviders !== 'function'
  )
    throw incompatible(
      'it must export hostedProvidersInstalled = true and createHostedProviders()'
    )
  return candidate.createHostedProviders as (
    selected: readonly Key[]
  ) => unknown
}

function incompatible(reason: string): ProviderConfigurationError {
  return new ProviderConfigurationError([
    `${HOSTED_PROVIDER_PACKAGE} is incompatible with this release: ${reason}.`,
  ])
}

function isMissingPackage(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code
  const message = error instanceof Error ? error.message : ''
  // Only the package itself being absent counts; a missing dependency inside
  // an installed package is a broken install and surfaces unchanged.
  return (
    (code === 'ERR_MODULE_NOT_FOUND' || code === 'MODULE_NOT_FOUND') &&
    new RegExp(
      `Cannot find (module|package) '${HOSTED_PROVIDER_PACKAGE}'`
    ).test(message)
  )
}
