import Link from 'next/link'
import { Fragment } from 'react'

import { cn } from '../lib/utils'
import type { ActivityResource, ActivityText } from './types'

const FOCUS_RING =
  'focus-visible:ring-ring rounded-sm focus-visible:ring-2 focus-visible:outline-none'

function withArticle(noun: string): string {
  return /^[aeiou]/i.test(noun) ? `an ${noun}` : `a ${noun}`
}

/** Number, then name, then noun. Never an internal id (D02). */
export function resourceText(resource: ActivityResource): string {
  const text =
    resource.reference?.trim() ||
    resource.label?.trim() ||
    withArticle(resource.noun)
  return resource.deleted ? `${text} (deleted)` : text
}

/**
 * Names and records stand out from the words around them. In the headline everything is already
 * medium weight, so they inherit; elsewhere they are medium weight.
 */
type TextWeight = 'inherit' | 'medium'
const NAME_WEIGHT: Record<TextWeight, string> = {
  inherit: '',
  medium: 'font-medium',
}

function ActivityResourceText({
  resource,
  weight,
}: {
  resource: ActivityResource
  weight: TextWeight
}) {
  const text = resourceText(resource)
  const named = Boolean(resource.reference?.trim() || resource.label?.trim())

  if (resource.deleted) {
    return <span className="text-muted-foreground break-words">{text}</span>
  }
  if (!named) {
    return <span className="break-words">{text}</span>
  }
  if (resource.href) {
    return (
      <Link
        href={resource.href}
        className={cn(
          'text-foreground break-words underline-offset-4 hover:underline',
          NAME_WEIGHT[weight],
          FOCUS_RING
        )}
      >
        {text}
      </Link>
    )
  }
  return <span className={cn('break-words', NAME_WEIGHT[weight])}>{text}</span>
}

/** Headlines and detail lines: plain words, names, record links. */
export function ActivityTextParts({
  parts,
  weight = 'medium',
}: {
  parts: readonly ActivityText[]
  weight?: TextWeight
}) {
  return (
    <>
      {parts.map((part, index) => (
        <Fragment key={index}>
          {typeof part === 'string' ? (
            part
          ) : 'strong' in part ? (
            <span className={cn('break-words', NAME_WEIGHT[weight])}>
              {part.strong}
            </span>
          ) : (
            <ActivityResourceText resource={part.resource} weight={weight} />
          )}
        </Fragment>
      ))}
    </>
  )
}
