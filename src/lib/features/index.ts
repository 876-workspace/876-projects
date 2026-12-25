import 'server-only'

import { cache } from 'react'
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
