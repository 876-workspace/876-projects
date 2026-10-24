import { AGENT_INSTRUCTIONS } from './agent-instructions'
import {
  guidanceApplicabilitySchema,
  guidanceArtifactInputSchema,
  guidanceRevisionInputSchema,
} from '../types/guidance'

export const deliveryLifecycleContract =
  'Record verification and results before ending a session. Finish with session_end, including outcome, summary and changedPaths.'
const guides = [
  {
    slug: 'projects-core',
    name: 'Agent sessions',
    summary: 'Track implementation with agent sessions and native todos.',
    body: AGENT_INSTRUCTIONS,
  },
  {
    slug: 'projects/progressive-docs',
    name: 'Progressive Docs',
    summary:
      'Check source coverage with docs_check and publish documentation units with docs_write.',
    body: 'Use docs_check over changed source paths. It returns coverage, missing units and compact templates. Use docs_write to publish source-anchored documentation units. Docs describe existing software; plans and execution reports belong to Issues and Runs.',
  },
]
export const systemGuidanceSeed = guides.map((guide) => ({
  artifact: guidanceArtifactInputSchema.parse({
    slug: guide.slug,
    name: guide.name,
    description: guide.summary,
    kind: 'guide',
    protected: guide.slug === 'projects-core',
  }),
  revision: guidanceRevisionInputSchema.parse({
    bodyMarkdown: guide.body,
    card: { summary: guide.summary, rules: [] },
    enforcement: 'optional',
    applicability: guidanceApplicabilitySchema.parse({}),
    changeSummary:
      'Replace legacy presence and documentation flows with agent sessions and documentation units',
  }),
}))
