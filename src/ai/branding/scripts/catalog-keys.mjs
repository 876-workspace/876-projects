// Derive the icon catalogue from the committed snapshot and route seed.
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')
const snapshot = JSON.parse(
  gunzipSync(
    readFileSync(
      resolve(
        repo,
        'apps/api/src/modules/ai-catalog/sources/models-dev.snapshot.json.gz'
      )
    )
  )
)
const routes = readFileSync(
  resolve(repo, 'sdk/src/ai-catalog/seed/routes.ts'),
  'utf8'
)
const labs = new Set(Object.keys(snapshot.models).map((id) => id.split('/')[0]))
const routeProviders = [
  ...routes.matchAll(/gatewayProviderKey:\s*'([^']+)'/g),
].map((match) => match[1])
const additional = [
  'openrouter',
  'vercel',
  'amazon-bedrock',
  'azure',
  'google-vertex',
  'groq',
  'together',
  'fireworks-ai',
  'deepinfra',
  'cerebras',
]
const providerIds = new Set([...labs, ...routeProviders, ...additional])
const providers = Object.keys(snapshot.providers)
  .filter((key) => providerIds.has(key))
  .sort()
process.stdout.write(
  `${JSON.stringify({ organizations: [...labs].sort().map((key) => ({ key })), providers: providers.map((key) => ({ key })) }, null, 2)}\n`
)
