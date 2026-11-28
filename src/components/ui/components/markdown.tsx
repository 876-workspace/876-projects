import MarkdownRenderer from 'react-markdown'
import rehypeHighlight from 'rehype-highlight'
import remarkGfm from 'remark-gfm'

import { DecisionChip } from '@/features/decisions/decision-chip'
import { GlossaryAnnotatedText } from '@/features/glossary/glossary-annotated-text'
import { FindingChip } from '@/features/reviews/finding-chip'
import { remarkFindingMentions } from '@/features/reviews/remark-finding-mentions'
import { remarkDecisionMentions } from '@/features/decisions/remark-decision-mentions'
import { MarkdownCodeBlock } from './markdown-code-block.js'
import { cn } from '../lib/utils.js'

type MarkdownProps = { content: string; className?: string }

const markdownTypography =
  '876-markdown text-foreground/90 text-[0.9375rem] leading-7 [&_a]:text-info [&_a]:underline [&_a]:underline-offset-2 [&_blockquote]:border-border [&_blockquote]:border-l-2 [&_blockquote]:pl-3 [&_blockquote]:text-muted-foreground [&_blockquote]:border-info/50 [&_code]:rounded [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-[0.85em] [&_h1]:mt-6 [&_h1]:mb-2 [&_h1]:text-xl [&_h1]:font-semibold [&_h2]:mt-5 [&_h2]:mb-2 [&_h2]:text-lg [&_h2]:font-semibold [&_h3]:mt-4 [&_h3]:mb-1.5 [&_h3]:text-base [&_h3]:font-semibold [&_h4]:mt-3 [&_h4]:text-[0.9375rem] [&_h4]:font-semibold [&_hr]:my-4 [&_hr]:border-border [&_li]:my-0.5 [&_li:has(input[type=checkbox])]:list-none [&_li:has(input[type=checkbox])]:-ml-5 [&_li:has(input[type=checkbox])]:flex [&_li:has(input[type=checkbox])]:items-start [&_li:has(input[type=checkbox]:checked)]:text-muted-foreground [&_li_input[type=checkbox]]:mt-2 [&_li_input[type=checkbox]]:mr-2 [&_ol]:my-3 [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:my-3 [&_pre]:bg-transparent [&_pre]:p-0 [&_pre_code]:bg-transparent [&_pre_code]:p-0 [&_pre_code]:text-inherit [&_pre_code]:text-[0.8125rem] [&_pre_code]:leading-6 [&_table]:w-full [&_table]:border-collapse [&_td]:border [&_td]:border-border [&_td]:p-2 [&_th]:border [&_th]:border-border [&_th]:bg-muted/60 [&_th]:text-left [&_th]:font-medium [&_tr:nth-child(even)]:bg-muted/30 [&_h1]:text-foreground [&_h2]:text-foreground [&_h3]:text-foreground [&_strong]:text-foreground [&_strong]:font-semibold [&_th]:p-2 [&_ul]:my-3 [&_ul]:list-disc [&_ul]:pl-5'

const DECISION_HREF = /^decision:([^/]*)\/(\d+)$/
const FINDING_HREF = /^finding:(.+)$/

function safeUrl(url: string): string {
  try {
    const protocol = new URL(url, 'https://876.local').protocol
    return ['http:', 'https:', 'mailto:', 'decision:', 'finding:'].includes(
      protocol
    )
      ? url
      : ''
  } catch {
    return ''
  }
}

export function Markdown({ content, className }: MarkdownProps) {
  return (
    <div
      className={cn(
        markdownTypography,
        'max-w-full min-w-0 [overflow-wrap:anywhere] [&_code]:break-words [&_img]:h-auto [&_img]:max-w-full',
        className
      )}
    >
      <MarkdownRenderer
        remarkPlugins={[
          remarkGfm,
          remarkDecisionMentions,
          remarkFindingMentions,
        ]}
        rehypePlugins={[
          [rehypeHighlight, { detect: true, ignoreMissing: true }],
        ]}
        urlTransform={safeUrl}
        components={{
          pre: MarkdownCodeBlock,
          p: ({ children, ...props }) => (
            <p {...props}>
              <GlossaryAnnotatedText>{children}</GlossaryAnnotatedText>
            </p>
          ),
          li: ({ children, ...props }) => (
            <li {...props}>
              <GlossaryAnnotatedText>{children}</GlossaryAnnotatedText>
            </li>
          ),
          blockquote: ({ children, ...props }) => (
            <blockquote {...props}>
              <GlossaryAnnotatedText>{children}</GlossaryAnnotatedText>
            </blockquote>
          ),
          td: ({ children, ...props }) => (
            <td {...props}>
              <GlossaryAnnotatedText>{children}</GlossaryAnnotatedText>
            </td>
          ),
          th: ({ children, ...props }) => (
            <th {...props}>
              <GlossaryAnnotatedText>{children}</GlossaryAnnotatedText>
            </th>
          ),
          a: ({ href, children, ...props }) => {
            const finding = href ? FINDING_HREF.exec(href) : null
            if (finding) return <FindingChip reference={finding[1]!} />
            const decision = href ? DECISION_HREF.exec(href) : null
            if (!decision)
              return (
                <a href={href} {...props}>
                  {children}
                </a>
              )
            return (
              <DecisionChip
                planKey={decision[1]}
                number={Number(decision[2])}
                label={String(children)}
              />
            )
          },
          table: ({ children, ...props }) => (
            <div className="my-3 max-w-full overflow-x-auto">
              <table {...props}>{children}</table>
            </div>
          ),
        }}
      >
        {content}
      </MarkdownRenderer>
    </div>
  )
}
