import {
  VOCABULARY_VERSION,
  agentVocabularyBlock,
} from '@876/projects/vocabulary'
import { softwareVocabularyBlock } from '@876/projects/software-vocabulary'
import { PROJECTS_WRITING_GUIDANCE } from '@876/projects/document-quality'

export { VOCABULARY_VERSION }

const PROGRESSIVE_DOCS_GUIDANCE = `## Agent workflow reports
Solo work needs no extra report unless requested. Every delegated unit submits a written Execution Report with the execution.report workflow before it ends; when a worker ends without one, 876 files a recovery report that the orchestrator reviews. Reports attach to the Execution and its Run, never to a standalone Issue. This applies across harnesses and CLIs; an orchestrator records reports for workers without Projects access. Details: projects_read resource guidance(slug="projects/workflows") and projects_read resource guidance(slug="projects/delegation").
## Progressive software documentation
Docs describe the software as it exists, so a person can understand it without reading the code. They are written progressively: you document the part you changed, when you change it. the docs.check workflow takes your changed paths and returns what to document, with a compact template for each page kind. the docs.write workflow publishes source-anchored pages. Use the docs.archive, docs.restore and docs.delete workflows to bulk archive, restore or permanently delete pages (docs.delete requires confirm: true). A path with no page counts as impact. Contracts (SDK exports, HTTP routes, data models, events, CLI commands) always need a page; other requirements accept a specific no-impact reason. When the docs.check workflow reports no profile or an empty Software map, run the docs.init workflow once for the repository; it maps applications and packages and leaves stub pages. Keep plans, todos, execution reports and run narration out of Docs. Repository documentation files are written only when the project allows it or the user asks. Full guide: projects_read resource guidance("projects/progressive-docs").`

/**
 * Vocabulary and writing guidance, served on demand as the `876://vocabulary`
 * resource instead of consuming every profile's server instructions.
 */
export function vocabularyResourceText(): string {
  return `${agentVocabularyBlock()}\n${softwareVocabularyBlock()}\n${PROJECTS_WRITING_GUIDANCE}\n${PROGRESSIVE_DOCS_GUIDANCE}\n`
}
