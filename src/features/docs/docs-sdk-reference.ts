import type { DocsSdkContract } from '@876/projects/contracts'

import type { DocsPanelExample } from './docs-page-view.js'

export type DocsSdkMethodContract = Extract<
  DocsSdkContract,
  { kind: 'sdk-method' }
>
export type DocsSdkTypeContract = Extract<DocsSdkContract, { kind: 'type' }>

/** The href of a written page by key: `<docs base>/<key>`, each segment encoded. */
export function docsKeyHref(base: string, key: string): string {
  return `${base}/${key.split('/').map(encodeURIComponent).join('/')}`
}

export const SDK_DELIVERY_TEXT = {
  object: 'Returns the object. A failure throws an error.',
  envelope:
    'Returns an object with data and error; exactly one of them is set.',
  'thrown-error': 'A failure throws an error.',
  'discriminated-result':
    'Returns a result whose status field tells success from failure.',
} as const

/**
 * A TypeScript example for an SDK method (D05): the qualified call with its
 * parameter names, unpacking an envelope when the result arrives in one.
 * Built from the discovered signature only; no sample values are invented.
 */
export function sdkTypescriptExample(
  contract: DocsSdkContract | null | undefined
): DocsPanelExample[] {
  if (contract?.kind !== 'sdk-method') return []
  const args = contract.parameters.map((parameter) => parameter.name).join(', ')
  const call = `await ${contract.qualifiedName}(${args})`
  const code =
    contract.returns.delivery === 'envelope'
      ? `const { data, error } = ${call}\nif (error) throw new Error(error.message)`
      : contract.returns.type && !/\bvoid\b/.test(contract.returns.type)
        ? `const result = ${call}`
        : call
  return [
    {
      language: 'typescript',
      title: contract.qualifiedName,
      code,
      call: contract.qualifiedName,
    },
  ]
}
