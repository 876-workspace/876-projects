import 'server-only'

import { cache } from 'react'
import * as Sentry from '@sentry/nextjs'
import {
  createAppExperimentResolver,
  createExperimentDecisionsFetcher,
} from '@876/projects/shared/core/platform/experiments'
import { getPlatformClient } from '@/lib/clients/platform'
import { PROJECTS_APP_SLUG } from '@/lib/projects-app'
import type { ProjectsFeatures, ProjectsUiFeatures } from '@/types/features'
import { isLocalIdentity } from '@/lib/configuration'

/**
 * Shell affordances are always available. Delivery rollout is evaluated
 * separately through the platform's seeded feature catalogue.
 */
const UI_FEATURES: ProjectsUiFeatures = {
  searchBar: true,
  themeSwitcher: true,
  globalAdd: true,
  appSwitcher: true,
  orgSwitcher: true,
}

export const AGENTS_FLAG = 'projects-agents'
export const resolveEnabledFeatures = cache(
  async (userId: string, organizationId: string) => {
    try {
      const result = await (
        await getPlatformClient()
      ).features.evaluate({
        appSlug: PROJECTS_APP_SLUG,
        userId,
        organizationId,
      })
      if (result.error) {
        Sentry.captureMessage(
          'Projects Live delivery flag evaluation unavailable',
          { level: 'error', extra: { errorCode: result.error.code } }
        )
        return [] as string[]
      }
      return result.data.data.map((feature) => feature.slug)
    } catch {
      Sentry.captureMessage('Projects feature evaluation unavailable', {
        level: 'error',
      })
      return [] as string[]
    }
  }
)

export async function getFeatures(): Promise<ProjectsFeatures> {
  return { uiFeatures: { ...UI_FEATURES, appSwitcher: !isLocalIdentity() } }
}

const getExperimentDecisions = cache(
  createExperimentDecisionsFetcher({
    appSlug: PROJECTS_APP_SLUG,
    getPlatformClient,
  })
)

/**
 * Resolves a PostHog experiment for the Projects app.
 */
export const getProjectsExperiment = createAppExperimentResolver(
  getExperimentDecisions
)
