'use client'
import { validateRichDoc } from '@876/projects/richdoc'
import { RichDocReader } from '@876/projects-ui/richdoc/reader'
import {
  ReferenceEnhancer,
  type ReferenceResolver,
} from '@876/projects-ui/richdoc/references'
import { Markdown } from '@876/ui/markdown'
import { stripMentionTokens } from '../mentions'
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
        className="text-fg mt-2 text-[13px] leading-6 [&_p]:my-2"
      />
    )
  return (
    <div className="text-fg mt-2 text-[13px]">
      <ReferenceEnhancer value={rich.doc} resolve={resolve}>
        <RichDocReader value={rich.doc} />
      </ReferenceEnhancer>
    </div>
  )
}
