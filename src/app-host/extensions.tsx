import type { ComponentType } from 'react'
import type {
  HostedPage,
  HostedProjectsClient,
  HostedProjectTab,
} from './extension-types'
import type { NavGroupDefinition } from '@876/projects/shared/core/access/index'

/**
 * Build-time UI extension composition.
 *
 * The community build compiles this empty default. A hosted distribution may
 * replace this module at build time by pointing `PROJECTS_EXTENSIONS_ENTRY`
 * at a private TypeScript module that exports the same shape. The webpack
 * alias in next.config.ts performs the substitution; no runtime route or
 * component injection exists.
 *
 * Locations are named and reviewed. A private extension that is not installed
 * compiles nothing — the location renders nothing.
 */
export type HostedUiExtensionLocation =
  'workspace-header-actions' | 'settings-account'

export type HostedUiExtension = {
  location: HostedUiExtensionLocation
  Component: ComponentType
}

export const hostedUiExtensions: readonly HostedUiExtension[] = []

/**
 * Named page, navigation and project-tab slots. Community registers none, so
 * the reviewed catch-all routes under `/x/<module>` render nothing and 404.
 * See `extension-types.ts` for the contracts.
 */
export const hostedPages: readonly HostedPage[] = []
export const hostedNavigation: readonly NavGroupDefinition[] = []
export const hostedProjectTabs: readonly HostedProjectTab[] = []

/**
 * Lets a hosted distribution obtain the request-scoped Projects client inside
 * its server actions, which cannot capture the page's `client` (it is not
 * serializable). Community actions need no such hook, so this is a no-op.
 */
export function registerHostedActionClient(
  _resolve: () => Promise<HostedProjectsClient>
): void {}

export function HostedExtensions({
  location,
}: {
  location: HostedUiExtensionLocation
}) {
  const installed = hostedUiExtensions.filter(
    (extension) => extension.location === location
  )
  if (!installed.length) return null
  return (
    <>
      {installed.map(({ Component }, index) => (
        <Component key={index} />
      ))}
    </>
  )
}
