/**
 * Fixture web entry. Substituted for `@/app-host/extensions` through
 * `PROJECTS_EXTENSIONS_ENTRY`, it fills every web slot with the marker.
 */
import type { ComponentType } from 'react'
import type {
  HostedPage,
  HostedProjectTab,
} from '../../../src/app-host/extension-types'
import type { NavGroupDefinition } from '@876/projects/shared/core/access/index'
import './sdk'
import { FIXTURE_MARKER, FIXTURE_MODULE } from './marker'

export type HostedUiExtensionLocation =
  'workspace-header-actions' | 'settings-account'
export type HostedUiExtension = {
  location: HostedUiExtensionLocation
  Component: ComponentType
}

const Badge = () => <span data-fixture-location>{FIXTURE_MARKER}</span>
export const hostedUiExtensions: readonly HostedUiExtension[] = [
  { location: 'workspace-header-actions', Component: Badge },
]
export function HostedExtensions({
  location,
}: {
  location: HostedUiExtensionLocation
}) {
  return hostedUiExtensions
    .filter((extension) => extension.location === location)
    .map(({ Component }, index) => <Component key={index} />)
}

const load = () => import('./web-page')
export const hostedPages: readonly HostedPage[] = [
  {
    module: FIXTURE_MODULE,
    scope: 'organization',
    title: `Fixture ${FIXTURE_MARKER}`,
    load,
  },
  {
    module: FIXTURE_MODULE,
    scope: 'project',
    title: `Fixture ${FIXTURE_MARKER}`,
    load,
  },
]
export const hostedNavigation: readonly NavGroupDefinition[] = [
  {
    key: 'work',
    entries: [
      {
        key: FIXTURE_MODULE,
        title: `Fixture ${FIXTURE_MARKER}`,
        href: `/x/${FIXTURE_MODULE}`,
        icon: 'issues',
      },
    ],
  },
]
export const hostedProjectTabs: readonly HostedProjectTab[] = [
  { module: FIXTURE_MODULE, label: `Fixture ${FIXTURE_MARKER}` },
]
