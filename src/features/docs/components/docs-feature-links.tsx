import Link from 'next/link'

import type { DocsFeatureReferences } from '../docs-feature-data.js'
import { docsPageHref } from '../docs-tree.js'
import { docsKeyName } from '../docs-units.js'

export type DocsFeatureLinkField = 'businessRules' | 'dependsOn'

/** The unit keys a feature field lists. */
export function docsFeatureKeys(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter(
        (key): key is string => typeof key === 'string' && key.trim() !== ''
      )
    : []
}

export function DocsFeatureLinks({
  name,
  keys,
  base,
  references = new Map(),
}: {
  name: DocsFeatureLinkField
  keys: string[]
  base: string
  references?: DocsFeatureReferences
}) {
  return (
    <ul className="divide-line mt-3 divide-y">
      {keys.map((key, index) => {
        const reference = references.get(key)
        return (
          <li key={`${key}:${index}`} className="flex flex-col gap-1 py-3">
            <div className="flex flex-wrap items-center gap-2">
              {reference?.pageKey ? (
                <Link
                  href={docsPageHref(base, reference.pageKey)}
                  className="focus-visible:outline-info rounded-sm font-medium underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2"
                >
                  {reference.title}
                </Link>
              ) : (
                <span className="font-medium">
                  {reference?.title ?? docsKeyName(key)}
                </span>
              )}
              {name === 'dependsOn' && reference?.kindLabel ? (
                <span className="text-fg-muted text-caption">
                  {reference.kindLabel}
                </span>
              ) : null}
            </div>
            {name === 'businessRules' && reference?.rule ? (
              <p>{reference.rule}</p>
            ) : null}
            {name === 'dependsOn' && reference?.summary ? (
              <p>{reference.summary}</p>
            ) : null}
          </li>
        )
      })}
    </ul>
  )
}

export async function DocsFeatureLinksData({
  references,
  ...props
}: Omit<Parameters<typeof DocsFeatureLinks>[0], 'references'> & {
  references: Promise<DocsFeatureReferences>
}) {
  return <DocsFeatureLinks {...props} references={await references} />
}
