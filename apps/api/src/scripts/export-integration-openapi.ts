import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { buildIntegrationOpenApi } from '../modules/integration/integration.openapi.js'

/** The checked-in copy of the integration OpenAPI document; `docs_collect_reference` reads it. */
const OUTPUT = fileURLToPath(
  new URL('../../openapi/integration.json', import.meta.url)
)

writeFileSync(OUTPUT, `${JSON.stringify(buildIntegrationOpenApi(), null, 2)}\n`)
