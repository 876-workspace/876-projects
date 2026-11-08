import { pathToFileURL } from 'node:url'
import {
  hostedEntry,
  isHostedComposeImport,
} from '../../../scripts/hosted-substitution-rule.mjs'

const target = hostedEntry('PROJECTS_PROVIDERS_ENTRY')

export async function resolve(specifier, context, nextResolve) {
  if (target && isHostedComposeImport(specifier, context.parentURL ?? ''))
    return nextResolve(pathToFileURL(target).href, context)
  return nextResolve(specifier, context)
}
