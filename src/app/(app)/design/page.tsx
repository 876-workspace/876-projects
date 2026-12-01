import type { Metadata } from 'next'
import type { CSSProperties, ReactNode } from 'react'

import { ThemeToggle } from '@/components/shell/theme-toggle'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { TONES } from '@/design-system/primitives/tone'
import tokens from '@/design-system/theme/tokens.json'
import { cn } from '@/lib/utils'

export const metadata: Metadata = { title: 'Design system' }

type Token = {
  $value: string
  $description?: string
  $extensions: { '876.console': { cssVar: string; dark?: string } }
}

function entries(group: Record<string, unknown>) {
  return Object.entries(group as Record<string, Token>).map(
    ([name, token]) => ({
      name,
      value: token.$value,
      description: token.$description ?? '',
      cssVar: token.$extensions['876.console'].cssVar,
      dark: token.$extensions['876.console'].dark,
    })
  )
}

const TYPE_SAMPLES = [
  {
    name: 'display',
    size: '56 phone, 52 desktop',
    className: 'text-display text-fg',
    text: '34.0%',
  },
  {
    name: 'title',
    size: '30 bold phone, 32 light desktop',
    className: 'text-title text-fg',
    text: 'Page title',
  },
  {
    name: 'stat',
    size: '28 phone, 26 desktop',
    className: 'text-stat text-fg',
    text: '1,240.00',
  },
  {
    name: 'heading',
    size: '19 bold phone, 16 desktop',
    className: 'text-heading text-fg',
    text: 'Card title',
  },
  {
    name: 'body',
    size: '15 phone, 14 desktop',
    className: 'text-body text-fg',
    text: 'Body, nav label and row title',
  },
  {
    name: 'small',
    size: '13',
    className: 'text-small text-fg-muted',
    text: 'Row meta, table head, description',
  },
  {
    name: 'caption',
    size: '12',
    className: 'text-caption text-fg-faint',
    text: 'Status pill and axis tick',
  },
] as const

/**
 * The living specification of the Console theme in Projects. Every swatch,
 * size and shadow reads a runtime `--console-*` property, so the page follows
 * the theme toggle, and the token list comes from `tokens.json` so it cannot
 * drift. Later phases add the components.
 */
export default function DesignPage() {
  return (
    <div className="projects-page">
      <ProjectsPageHeader
        title="Design system"
        description="Every token the Console theme defines, in both themes."
        actions={<ThemeToggle className="w-auto" />}
      />

      <Section title="Colors">
        <div className="grid grid-cols-2 gap-x-4 gap-y-5 md:grid-cols-3 xl:grid-cols-4">
          {entries(tokens.color).map((token) => (
            <Swatch key={token.name} token={token} />
          ))}
        </div>
      </Section>

      <Section title="Tones">
        <p className="text-small text-fg-muted">
          Seven tones, no orange. Pink is bad, green good, amber at risk, blue
          data and the accent, slate neutral; violet and teal are categorical
          only.
        </p>
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4 xl:grid-cols-7">
          {TONES.map((tone) => (
            <div key={tone} data-tone={tone} className="flex flex-col gap-2">
              <div className="rounded-control flex h-16 overflow-hidden">
                <span className="flex-1 bg-(--tone)" />
                <span className="flex-1 bg-(--tone-tint)" />
                <span className="flex-1 bg-(--tone-soft)" />
              </div>
              <span className="text-small font-medium text-(--tone-fg)">
                {tone}
              </span>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Type">
        <div className="flex flex-col gap-5">
          {TYPE_SAMPLES.map((sample) => (
            <div
              key={sample.name}
              className="border-divider flex flex-col gap-1 border-b pb-4 last:border-b-0 last:pb-0"
            >
              <span className="text-small text-fg-muted">
                {sample.name} · {sample.size}
              </span>
              <span className={sample.className}>{sample.text}</span>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Sizes and radii">
        <div className="flex flex-wrap items-end gap-6">
          {entries(tokens.dimension)
            .filter((token) => token.name.startsWith('radius-'))
            .map((token) => (
              <div key={token.name} className="flex flex-col items-start gap-2">
                <div
                  className="bg-raised border-line-strong size-16 border"
                  style={{ borderRadius: `var(${token.cssVar})` }}
                />
                <span className="text-small text-fg">{token.name}</span>
                <span className="text-caption text-fg-muted">
                  {token.value}
                </span>
              </div>
            ))}
        </div>
        <div className="flex flex-col gap-3">
          {entries(tokens.dimension)
            .filter((token) => !token.name.startsWith('radius-'))
            .map((token) => (
              <div
                key={token.name}
                className="grid grid-cols-[10rem_5rem_1fr] items-center gap-4"
              >
                <span className="text-small text-fg">{token.name}</span>
                <span className="text-small text-fg-muted tabular-nums">
                  {token.value}
                </span>
                <span className="text-caption text-fg-faint truncate">
                  {token.description}
                </span>
              </div>
            ))}
        </div>
      </Section>

      <Section title="Shadows">
        <div className="grid grid-cols-2 gap-6 md:grid-cols-3">
          {entries(tokens.shadow).map((token) => (
            <div key={token.name} className="flex flex-col gap-2">
              <div
                className="bg-raised rounded-panel h-20"
                style={{ boxShadow: `var(${token.cssVar})` }}
              />
              <span className="text-small text-fg">{token.name}</span>
              <span className="text-caption text-fg-muted">
                {token.description}
              </span>
            </div>
          ))}
        </div>
      </Section>
    </div>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="ds-card p-card flex flex-col gap-5">
      <h2 className="text-heading text-fg">{title}</h2>
      {children}
    </section>
  )
}

function Swatch({
  token,
}: {
  token: {
    name: string
    value: string
    cssVar: string
    dark?: string
    description: string
  }
}) {
  const style: CSSProperties = { background: `var(${token.cssVar})` }

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div
        className={cn('border-line-strong rounded-control h-16 border')}
        style={style}
      />
      <div className="flex min-w-0 flex-col">
        <span className="text-small text-fg font-medium">{token.name}</span>
        <span className="text-caption text-fg-muted tabular-nums">
          {token.value}
          {token.dark ? ` / ${token.dark}` : ''}
        </span>
        <span className="text-caption text-fg-faint truncate">
          {token.description}
        </span>
      </div>
    </div>
  )
}
