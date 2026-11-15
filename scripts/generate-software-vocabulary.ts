#!/usr/bin/env tsx
/** Repeatable generator for docs/projects/software-vocabulary.md. Prints to stdout. */
import { generateSoftwareVocabularyDocument } from '../sdk/src/software-vocabulary.js'
import { generateDocsVocabularyDocument } from '../sdk/src/docs-vocabulary.js'

process.stdout.write(`# Software vocabulary

This document is generated. Do not hand-edit it; edit
\`sdk/src/software-vocabulary.ts\` and regenerate with:

\`\`\`bash
pnpm tsx scripts/generate-software-vocabulary.ts > docs/projects/software-vocabulary.md
\`\`\`

Work terms (Project, Goal, Issue, Plan, Run and the rest) are in
[terminology.md](modern-work-vocabulary/terminology.md). A work term is never a
kind on the Software map.

${generateSoftwareVocabularyDocument()}

${generateDocsVocabularyDocument()}
`)
