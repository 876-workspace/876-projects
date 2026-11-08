import { pathToFileURL } from 'node:url'
import {
  hostedEntry,
  isExtensionsManifestImport,
  isHostedComposeImport,
} from '../../../scripts/hosted-substitution-rule.mjs'

const providers = hostedEntry('PROJECTS_PROVIDERS_ENTRY')
const apiExtensions = hostedEntry('PROJECTS_API_EXTENSIONS_ENTRY')

export async function resolve(specifier, context, nextResolve) {
  const importer = context.parentURL ?? ''
  if (providers && isHostedComposeImport(specifier, importer))
    return nextResolve(pathToFileURL(providers).href, context)
  if (apiExtensions && isExtensionsManifestImport(specifier, importer))
    return nextResolve(pathToFileURL(apiExtensions).href, context)
  return nextResolve(specifier, context)
}
