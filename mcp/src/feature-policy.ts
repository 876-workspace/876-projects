import type { AgentFeatures } from '@876/projects/agent-configuration'

export const DEFAULT_FEATURES: AgentFeatures = {
  liveSessions: true,
  goals: true,
  cycles: true,
  timeTracking: true,
  captures: true,
  transcriptCapture: false,
}

/** Tools absent from this map are available independently of features. */
export const TOOL_FEATURES: Readonly<Record<string, keyof AgentFeatures>> = {
  'session.start': 'liveSessions',
  'session.update': 'liveSessions',
  'session.end': 'liveSessions',
  'session.list': 'liveSessions',
  'session.live': 'liveSessions',
  'goal.get': 'goals',
  'goal.list': 'goals',
  'goal.create': 'goals',
  'goal.update': 'goals',
  'goal.delete': 'goals',
  'cycle.create': 'cycles',
  'cycle.delete': 'cycles',
  'goal_comment.create': 'goals',
  'goal_comment.list': 'goals',
  'cycle.get': 'cycles',
  'cycle.list': 'cycles',
  'cycle.update': 'cycles',
  'time_entry.list': 'timeTracking',
  'time_entry.create': 'timeTracking',
  'time_entry.update': 'timeTracking',
  'time_entry.delete': 'timeTracking',
  'time_summary.get': 'timeTracking',
  'report.get_time': 'timeTracking',
  'capture.create': 'captures',
  'capture.list': 'captures',
  'capture.promote': 'captures',
  'capture.develop_into_plan': 'captures',
}

/** Feature ownership of bundled guidance cards; null means always applicable. */
export const GUIDANCE_CARD_FEATURES: Readonly<
  Record<string, keyof AgentFeatures | null>
> = {
  'projects-core': 'liveSessions',
  'projects/workflows': 'liveSessions',
  'projects/progressive-docs': null,
}

export function guidanceCardEnabled(slug: string, features: AgentFeatures) {
  const feature = GUIDANCE_CARD_FEATURES[slug]
  return feature == null || features[feature]
}

export function toolFeatureEnabled(name: string, features: AgentFeatures) {
  const feature = TOOL_FEATURES[name]
  return feature === undefined || features[feature]
}

export {
  mentionsDisabledFeature,
  filterFeatureInstructions,
} from '@876/projects/guidance'
