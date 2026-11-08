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

/** The app's server-only Projects SDK client, as Community pages use it. */
export type HostedProjectsClient =
  typeof import('@/lib/clients/projects').projects

/**
 * Props passed to an extension page component. The page renders as a server
 * component after authentication and the page's `requires` check, so it can
 * load data directly with `client`. Do not pass `client` to client components.
 */
export type HostedPageProps = {
  /** Path segments after `/x/<module>`; empty for the module root. */
  path: readonly string[]
  /** Set for project-scoped pages. */
  projectId?: string
  /** The signed-in user's active organization. */
  organizationId: string
  userId: string
  /** The caller's Team actor membership, when one resolves. */
  actorMembershipId?: string
  /** The request's query string; repeated keys are arrays. */
  searchParams: Readonly<Record<string, string | string[] | undefined>>
  /** Server-side Projects SDK client scoped by the caller's session. */
  client: HostedProjectsClient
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
  /**
   * Legacy Community URLs that should redirect to this page, for example
   * `{ from: '/time/approvals', segment: 'approvals' }`. `from` must be in the
   * reviewed allow-list (`HOSTED_REDIRECT_SOURCES`) for this module and scope;
   * the target is always this registered page, so a redirect can never point
   * outside `/x/`. Community-only builds register none and keep their routes.
   */
  redirects?: readonly HostedPageRedirect[]
}

export type HostedPageRedirect = {
  /** Legacy path, e.g. `/time` or `/projects/:id/time`. */
  from: string
  /** Optional sub-path under the module, without a leading slash. */
  segment?: string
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
