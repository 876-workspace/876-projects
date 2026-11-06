'use client'

import type { ReactionSubjectType, ReactionSummary } from '@876/projects'
import { useId, useRef, useState } from 'react'

import { reactionsClient } from '@/lib/client/collaboration'

/** The fixed set offered by the add-reaction picker. */
export const REACTION_EMOJI = ['👍', '👎', '❤️', '🎉', '😄', '😕', '🚀', '👀']

const CHIP =
  'focus-visible:outline-info inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-full border px-2.5 text-caption focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-60'

export function reactionLabel(reaction: ReactionSummary): string {
  const noun = reaction.count === 1 ? 'reaction' : 'reactions'
  return `${reaction.emoji} ${reaction.count} ${noun}${reaction.reactedByMe ? ', including you' : ''}`
}

function reactionTitle(
  reaction: ReactionSummary,
  userLabels: Readonly<Record<string, string>>,
  currentUserId?: string | null
): string {
  const names = reaction.userIds.map((id) =>
    id === currentUserId ? 'You' : (userLabels[id] ?? 'Unknown member')
  )
  const more = reaction.count - reaction.userIds.length
  if (more > 0) names.push(`${more} more`)
  if (names.length === 0)
    return reaction.reactedByMe ? 'You reacted' : 'No reactors listed'
  return `Reacted with ${reaction.emoji}: ${names.join(', ')}`
}

function applyToggle(
  reactions: readonly ReactionSummary[],
  emoji: string,
  active: boolean,
  currentUserId?: string | null
): ReactionSummary[] {
  const existing = reactions.find((reaction) => reaction.emoji === emoji)
  if (!existing) {
    if (!active) return [...reactions]
    return [
      ...reactions,
      {
        emoji,
        count: 1,
        reactedByMe: true,
        userIds: currentUserId ? [currentUserId] : [],
      },
    ]
  }
  const count = existing.count + (active ? 1 : -1)
  if (count <= 0) return reactions.filter((reaction) => reaction !== existing)
  return reactions.map((reaction) =>
    reaction === existing
      ? {
          ...reaction,
          count,
          reactedByMe: active,
          userIds: currentUserId
            ? active
              ? [...reaction.userIds, currentUserId]
              : reaction.userIds.filter((id) => id !== currentUserId)
            : reaction.userIds,
        }
      : reaction
  )
}

const NO_REACTIONS: readonly ReactionSummary[] = []

type ReactionBarProps = {
  subjectType: ReactionSubjectType
  subjectId: string
  reactions?: readonly ReactionSummary[]
  userLabels?: Readonly<Record<string, string>>
  currentUserId?: string | null
}

/**
 * Reactions under a comment, Status Update or Post.
 *
 * Toggles are optimistic and roll back with a visible message when the
 * service rejects them. Reacted state is carried by `aria-pressed`, a check
 * mark and the accessible label, never by colour alone.
 */
export function ReactionBar({
  subjectType,
  subjectId,
  reactions = NO_REACTIONS,
  userLabels = {},
  currentUserId,
}: ReactionBarProps) {
  const [items, setItems] = useState<ReactionSummary[]>([...reactions])
  const [lastReactions, setLastReactions] = useState(reactions)
  if (reactions !== lastReactions) {
    setLastReactions(reactions)
    setItems([...reactions])
  }
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [picking, setPicking] = useState(false)
  const pickerId = useId()
  const addRef = useRef<HTMLButtonElement>(null)

  async function toggle(emoji: string) {
    if (pending) return
    const previous = items
    const active = !previous.some(
      (reaction) => reaction.emoji === emoji && reaction.reactedByMe
    )
    setItems(applyToggle(previous, emoji, active, currentUserId))
    setPending(true)
    setError(null)
    const result = await reactionsClient.toggle({
      subjectType,
      subjectId,
      emoji,
      active,
    })
    setPending(false)
    if (result.error || !result.data) {
      setItems(previous)
      setError(result.error?.message ?? 'The reaction could not be saved.')
      return
    }
    setItems(result.data.reactions)
  }

  function closePicker() {
    setPicking(false)
    addRef.current?.focus()
  }

  return (
    <div
      role="group"
      aria-label="Reactions"
      aria-busy={pending}
      className="mt-2 flex flex-wrap items-center gap-1.5"
    >
      {items.map((reaction) => (
        <button
          key={reaction.emoji}
          type="button"
          aria-pressed={reaction.reactedByMe}
          aria-label={reactionLabel(reaction)}
          title={reactionTitle(reaction, userLabels, currentUserId)}
          disabled={pending}
          onClick={() => void toggle(reaction.emoji)}
          className={`${CHIP} ${
            reaction.reactedByMe
              ? 'border-info bg-info/10 text-fg font-medium'
              : 'border-line text-fg-muted hover:border-line-strong'
          }`}
        >
          <span aria-hidden="true">{reaction.emoji}</span>
          <span aria-hidden="true">{reaction.count}</span>
          {reaction.reactedByMe ? <span aria-hidden="true">✓</span> : null}
        </button>
      ))}
      <button
        ref={addRef}
        type="button"
        aria-label="Add reaction"
        aria-expanded={picking}
        aria-controls={pickerId}
        title="Add reaction"
        disabled={pending}
        onClick={() => setPicking((open) => !open)}
        className={`${CHIP} border-line text-fg-muted hover:border-line-strong`}
      >
        <span aria-hidden="true">☺ +</span>
      </button>
      {picking ? (
        <div
          id={pickerId}
          role="group"
          aria-label="Choose a reaction"
          onKeyDown={(event) => {
            if (event.key === 'Escape') closePicker()
          }}
          className="border-line bg-surface flex flex-wrap gap-1 rounded-lg border p-1"
        >
          {REACTION_EMOJI.map((emoji) => (
            <button
              key={emoji}
              type="button"
              aria-label={`React with ${emoji}`}
              title={`React with ${emoji}`}
              disabled={pending}
              onClick={() => {
                setPicking(false)
                void toggle(emoji)
              }}
              className="focus-visible:outline-info hover:bg-hover size-9 cursor-pointer rounded-md text-lg focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              {emoji}
            </button>
          ))}
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="text-bad text-caption basis-full">
          {error}
        </p>
      ) : null}
    </div>
  )
}
