import type { DocsEndpointContract } from '@876/projects/contracts'

import { isEmptyDocsValue, type DocsPanelExample } from './docs-page-view.js'

/** The reader sections every endpoint page has (D04), and the fields that fill each. */
export const ENDPOINT_CORE_SECTIONS = [
  { title: 'Parameters', fields: ['params', 'requestBody'] },
  { title: 'Returns', fields: ['responses'] },
  { title: 'Errors', fields: ['errors'] },
] as const

/**
 * The core sections an endpoint page has nothing for: no stored field and,
 * for Errors, no discovered `raises`. The reader shows them as gaps.
 */
export function endpointGaps(
  blocks: readonly { fields: Record<string, unknown> }[],
  contract: DocsEndpointContract | null | undefined
): string[] {
  return ENDPOINT_CORE_SECTIONS.filter((section) => {
    const stored = blocks.some((block) =>
      section.fields.some((name) => !isEmptyDocsValue(block.fields[name]))
    )
    if (stored) return false
    if (section.title === 'Errors' && contract?.raises.length) return false
    return true
  }).map((section) => section.title)
}

/** True when stored fields already describe the endpoint's errors. */
export function hasStoredErrors(
  blocks: readonly { fields: Record<string, unknown> }[]
): boolean {
  return blocks.some((block) => !isEmptyDocsValue(block.fields.errors))
}

/** The error reference anchor of a code: `<docs base>/error-reference#<code>`. */
export function errorReferenceHref(base: string, code: string): string {
  return `${base}/error-reference#${encodeURIComponent(code)}`
}

/**
 * The SDK call for each SDK method that implements the endpoint, for the
 * right-hand code panel (D04). The signature is shown as stored; nothing is
 * made up when there is none.
 */
export function endpointSdkExamples(
  contract: DocsEndpointContract | null | undefined
): DocsPanelExample[] {
  return (contract?.sdkMethods ?? []).map((method) => ({
    language: 'typescript',
    title: `SDK: ${method.name}`,
    code: method.signature
      ? `// ${method.name}\n${method.signature}`
      : `// ${method.name}`,
    call: method.name,
  }))
}
