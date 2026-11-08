import type { ComponentType } from 'react'
import type {
  NavGroupDefinition,
  NavRequirement,
} from '@876/projects/shared/core/access/index'

/**
 * Contracts for the named build-time web extension slots. A hosted
 * distribution imports these types and exports the matching values from the
 * module it substitutes for `@/app-host/extensions`.
 */

/** Props passed to an extension page component. */
export type HostedPageProps = {
  /** Path segments after `/x/<module>`; empty for the module root. */
  path: readonly string[]
  /** Set for project-scoped pages. */
  projectId?: string
}

export type HostedPage = {
  /** Mount key; see `isExtensionModuleKey`. */
  module: string
  /** `organization` pages live at `/x/<module>`, `project` pages at `/projects/:id/x/<module>`. */
  scope: 'organization' | 'project'
  title: string
  /** Same gate as built-in navigation; evaluated on the server before the page loads. */
  requires?: NavRequirement
  load: () => Promise<{ default: ComponentType<HostedPageProps> }>
}

export type HostedProjectTab = {
  /** Module of a registered project-scoped page. */
  module: string
  label: string
  /** Optional sub-path under the module, without a leading slash. */
  segment?: string
  requires?: NavRequirement
  /** Listed under the "More" disclosure. Defaults to true. */
  overflow?: boolean
}

export type HostedExtensionSlots = {
  pages: readonly HostedPage[]
  navigation: readonly NavGroupDefinition[]
  projectTabs: readonly HostedProjectTab[]
}
