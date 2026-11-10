import type { RequestHandler, Router } from 'express'
import type { GuidanceEntry } from '@876/projects/guidance'
import type { PreferenceDefinition } from '@876/projects/preferences'
import type { requireModules } from '../http/module-access.js'
import type { PortalHost } from './portal-host.js'
import type { authorizeProjectsScope } from '../http/scoped-auth.js'

/**
 * Guidance that lives outside the Projects database, such as a hosted
 * distribution's curated announcements. Entries are labelled with their
 * `source` and can never be `mandatory`.
 */
export type GuidanceSource = {
  /** Stable identifier, used for attribution and diagnostics. */
  id: string
  /** Published entries visible to the organization on the channel. */
  entries(context: {
    organizationId: string
    channel: 'stable' | 'canary'
  }): Promise<GuidanceEntry[]>
}

/** Shared helpers an extension router receives instead of importing API internals. */
export type ExtensionRouterHelpers = {
  /** Authenticates the caller; already applied to every extension mount. */
  requireInternalKey: RequestHandler
  /** Checks a service scope on the request after authentication. */
  authorizeProjectsScope: typeof authorizeProjectsScope
  /** Requires the organization to have every named module enabled and entitled. */
  requireModules: typeof requireModules
  /**
   * Creates a router that can read `:organizationId`. Use it instead of
   * importing Express, so the extension never carries its own copy.
   */
  createRouter(): Router
  /**
   * Community services the hosted Client Portal router reads through (issues,
   * goals, comments, discussions, attachment links, activity, notifications).
   */
  portalHost: PortalHost
}

export type { PortalHost } from './portal-host.js'

export type ApiRouterExtension = {
  /** Mount key; see `isExtensionModuleKey`. */
  module: string
  create(helpers: ExtensionRouterHelpers): Router
}

export type ApiJobExtension = {
  /** Unique id; triggered by `POST /internal/extension-jobs/:jobId`. */
  id: string
  /** Cron expression for the scheduler that calls the internal route; informational. */
  schedule?: string
  run(context: { now: Date }): Promise<void>
}

/**
 * Build-time API extension slots. Community compiles the empty default in
 * `manifest.ts`; a hosted distribution substitutes that module through
 * `PROJECTS_API_EXTENSIONS_ENTRY` with one exporting the same shape.
 */
export type ApiExtensions = {
  /** Mounted at `/v1/organizations/:organizationId/x/<module>` behind authentication. */
  apiRouters: readonly ApiRouterExtension[]
  /**
   * Mounted at `/portal/organizations/:organizationId/x/<module>` without the
   * internal-key guard, for surfaces such as a client portal that bring their
   * own authentication.
   */
  publicRouters: readonly ApiRouterExtension[]
  guidanceSources: readonly GuidanceSource[]
  jobs: readonly ApiJobExtension[]
  preferenceDefinitions: readonly PreferenceDefinition[]
}
