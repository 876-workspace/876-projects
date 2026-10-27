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
  session_start: 'liveSessions',
  session_update: 'liveSessions',
  session_end: 'liveSessions',
  sessions_list: 'liveSessions',
  goal_get: 'goals',
  goals_list: 'goals',
  goal_create: 'goals',
  goal_update: 'goals',
  cycle_get: 'cycles',
  cycles_list: 'cycles',
  time_entries_list: 'timeTracking',
  time_entry_create: 'timeTracking',
  time_summary: 'timeTracking',
  report_time: 'timeTracking',
  capture_create: 'captures',
  captures_list: 'captures',
  capture_promote: 'captures',
  capture_develop_into_plan: 'captures',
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

const featureWords: Record<keyof AgentFeatures, RegExp> = {
  liveSessions:
    /\b(?:sessions?|presence|session_start|session_update|session_end|sessions_list)\b/i,
  goals: /\bgoals?\b/i,
  cycles: /\bcycles?\b/i,
  timeTracking: /\b(?:time tracking|time entries|timesheets?)\b/i,
  captures: /\bcaptures?\b/i,
  transcriptCapture: /\b(?:transcripts?|traces?|session[- ]logs?)\b/i,
}

export function mentionsDisabledFeature(text: string, features: AgentFeatures) {
  return (Object.keys(featureWords) as (keyof AgentFeatures)[]).some(
    (feature) => !features[feature] && featureWords[feature].test(text)
  )
}

export function filterFeatureInstructions(
  text: string,
  features: AgentFeatures
) {
  if (!mentionsDisabledFeature(text, features)) return text
  return text
    .split(/(?<=[.!?])\s+/)
    .filter((sentence) => !mentionsDisabledFeature(sentence, features))
    .join(' ')
}
