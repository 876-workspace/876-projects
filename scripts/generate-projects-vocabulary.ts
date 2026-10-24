#!/usr/bin/env tsx
/** Repeatable generator for docs/projects/modern-work-vocabulary/terminology.md. Prints to stdout. */
import {
  generateTerminologyTable,
  VOCABULARY_VERSION,
} from '../packages/projects/src/vocabulary.js'

const table = generateTerminologyTable()

process.stdout.write(`# Projects terminology (vocabulary v${VOCABULARY_VERSION})

This document is generated. Do not hand-edit term definitions; edit
\`packages/projects/src/vocabulary.ts\` and regenerate with:

\`\`\`bash
pnpm tsx scripts/generate-projects-vocabulary.ts > docs/projects/modern-work-vocabulary/terminology.md
\`\`\`

${table}

Goals use the Milestone entity; Goal is not a work-item type. There are no compatibility
aliases, flags, or hints; historical text stays verbatim.
`)
