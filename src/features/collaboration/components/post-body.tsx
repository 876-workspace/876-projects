'use client'
import { validateRichDoc } from '@876/projects/richdoc'
import { RichDocReader } from '@/features/richdoc/reader'
import {
  ReferenceEnhancer,
  type ReferenceResolver,
} from '@/features/richdoc/references'
import { Markdown } from '@/components/ui/components/markdown'
import { stripMentionTokens } from '../mentions.js'
import type { UiDiscussionPost } from '@/types/collaboration'
export function PostReplyBody({
  post,
  resolve,
}: {
  post: UiDiscussionPost
  resolve: ReferenceResolver
}) {
  const rich =
    post.contentFormat === 'richdoc' && post.content !== undefined
      ? validateRichDoc(post.content)
      : null
  if (!rich || !rich.success)
    return (
      <Markdown
        content={stripMentionTokens(post.bodyMarkdown)}
        className="text-fg text-small mt-2 leading-6 [&_p]:my-2"
      />
    )
  return (
    <div className="text-fg text-small mt-2">
      <ReferenceEnhancer value={rich.doc} resolve={resolve}>
        <RichDocReader value={rich.doc} />
      </ReferenceEnhancer>
    </div>
  )
}
