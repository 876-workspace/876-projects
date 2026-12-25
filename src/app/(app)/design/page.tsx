import type { Metadata } from 'next'
import type { CSSProperties, ReactNode } from 'react'

import { ThemeToggle } from '@/components/shell/theme-toggle'
import {
  BarChart3,
  Bell,
  Building2,
  Home,
  InboxIcon,
  LayoutGrid,
  PlusIcon,
  Settings,
  Users,
} from '@/components/ui/icons'
import { Callout } from '@/design-system/data/callout'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/design-system/data/empty'
import { Skeleton } from '@/design-system/data/skeleton'
import { Checkbox } from '@/design-system/forms/checkbox'
import { FormRow, FormRowGroup } from '@/design-system/forms/form-row'
import { Input } from '@/design-system/forms/input'
import { Label } from '@/design-system/forms/label'
import {
  NativeSelect,
  NativeSelectOption,
} from '@/design-system/forms/native-select'
import { RadioGroup, RadioGroupItem } from '@/design-system/forms/radio-group'
import { Switch } from '@/design-system/forms/switch'
import { Textarea } from '@/design-system/forms/textarea'
import {
  Page,
  PageDescription,
  PageHeader,
  PageTitle,
} from '@/design-system/layout/page'
import { Avatar, AvatarFallback } from '@/design-system/primitives/avatar'
import { Badge } from '@/design-system/primitives/badge'
import { Button } from '@/design-system/primitives/button'
import { CustomerAvatar } from '@/design-system/primitives/customer-avatar'
import { DeltaPill } from '@/design-system/primitives/delta-pill'
import { FilterChip } from '@/design-system/primitives/filter-chip'
import { IconTile } from '@/design-system/primitives/icon-tile'
import { OrgAvatar } from '@/design-system/primitives/org-avatar'
import { Separator } from '@/design-system/primitives/separator'
import { TONES, type ToneName } from '@/design-system/primitives/tone'
import { requireProjectsContext } from '@/lib/auth/require-projects-context'
import tokens from '@/design-system/theme/tokens.json'
import { cn } from '@/lib/utils'

import { DataLayoutSpecimens } from './_components/data-layout-specimens'
import { InsightSpecimens } from './_components/insight-specimens'
import { FormSpecimens } from './_components/form-specimens'
import { OverlaySpecimens } from './_components/overlay-specimens'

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

const SOFT_TILES: ToneName[] = [
  'neutral',
  'positive',
  'negative',
  'info',
  'warning',
]

const DESTINATIONS: { label: string; tone: ToneName; icon: typeof Home }[] = [
  { label: 'Home', tone: 'slate', icon: Home },
  { label: 'Users', tone: 'blue', icon: Users },
  { label: 'Organizations', tone: 'violet', icon: Building2 },
  { label: 'Inbox', tone: 'pink', icon: InboxIcon },
  { label: 'Projects', tone: 'teal', icon: LayoutGrid },
  { label: 'Reports', tone: 'green', icon: BarChart3 },
  { label: 'Notifications', tone: 'pink', icon: Bell },
  { label: 'Settings', tone: 'slate', icon: Settings },
]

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
 * The living specification of the Console design system in Projects. Every
 * swatch, size and shadow reads a runtime `--console-*` property, so the page
 * follows the theme toggle, and the token list comes from `tokens.json` so it
 * cannot drift.
 */
export default async function DesignPage() {
  await requireProjectsContext()

  return (
    <Page>
      <PageHeader actions={<ThemeToggle className="w-auto" />}>
        <PageTitle>Design system</PageTitle>
        <PageDescription>
          Every token, primitive, form control, overlay, data and layout module,
          in both themes.
        </PageDescription>
      </PageHeader>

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
        <Separator />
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

      <Section title="Buttons">
        <Row label="Variants">
          <Button>Primary</Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="outline">Outline</Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="destructive">Delete</Button>
          <Button variant="link">Link</Button>
          <Button disabled>Disabled</Button>
        </Row>
        <p className="text-small text-fg-muted">
          The primary is charcoal. Destructive is soft pink and turns solid on
          hover. No other button takes a colour.
        </p>
        <Row label="Sizes">
          <Button size="xs">Extra small</Button>
          <Button size="sm">Small</Button>
          <Button>Default</Button>
          <Button size="lg">Large</Button>
        </Row>
        <Row label="Icon">
          <Button size="icon" variant="outline" aria-label="Add">
            <PlusIcon />
          </Button>
          <Button size="icon-sm" variant="outline" aria-label="Add">
            <PlusIcon />
          </Button>
          <Button>
            <PlusIcon />
            With icon
          </Button>
        </Row>
      </Section>

      <Section title="Status and chips">
        <Row label="Status pill">
          <Badge>Draft</Badge>
          <Badge tone="positive">On target</Badge>
          <Badge tone="warning">At risk</Badge>
          <Badge tone="negative">Below target</Badge>
          <Badge tone="info">In review</Badge>
          <Badge tone="violet">Owner</Badge>
          <Badge tone="teal">Member</Badge>
        </Row>
        <Row label="Status, compact">
          <Badge variant="dot">Draft</Badge>
          <Badge variant="dot" tone="positive">
            On target
          </Badge>
          <Badge variant="dot" tone="warning">
            At risk
          </Badge>
          <Badge variant="dot" tone="negative">
            Below target
          </Badge>
        </Row>
        <Row label="Outline and link">
          <Badge variant="outline">Open-ended value</Badge>
          <Badge variant="outline" tone="info">
            Set by the app
          </Badge>
          <Badge variant="link" render={<a href="/design" />}>
            Linked
          </Badge>
        </Row>
        <Row label="Delta">
          <DeltaPill direction="up">6.2%</DeltaPill>
          <DeltaPill direction="down">1.2 pts</DeltaPill>
          <DeltaPill direction="up" tone="bad">
            3.0%
          </DeltaPill>
        </Row>
        <Row label="Filter chip">
          <FilterChip label="Status">Active</FilterChip>
          <FilterChip label="Status" tone="warning" count={4}>
            At risk
          </FilterChip>
          <FilterChip label="Owner" active>
            Me
          </FilterChip>
        </Row>
        <Row label="Icon tile, soft">
          {SOFT_TILES.map((tone) => (
            <IconTile key={tone} tone={tone} size="lg">
              <Home />
            </IconTile>
          ))}
        </Row>
        <Row label="Destination icon, solid">
          {DESTINATIONS.map(({ label, tone, icon: Icon }) => (
            <span key={label} className="flex items-center gap-2">
              <IconTile tone={tone} variant="solid" aria-hidden="true">
                <Icon />
              </IconTile>
              <span className="text-small text-fg">{label}</span>
            </span>
          ))}
        </Row>
        <Row label="Icon tile sizes">
          {(['sm', 'md', 'lg', 'xl'] as const).map((size) => (
            <IconTile key={size} tone="blue" variant="solid" size={size}>
              <Users />
            </IconTile>
          ))}
        </Row>
        <Row label="Avatars">
          <Avatar>
            <AvatarFallback>AM</AvatarFallback>
          </Avatar>
          <CustomerAvatar name="Ada Lovelace" />
          <CustomerAvatar name="Northwind Studio" shape="rounded" />
          <OrgAvatar name="876 Labs" size="sm" />
          <OrgAvatar name="876 Labs" size="md" />
          <OrgAvatar name="876 Labs" size="lg" />
        </Row>
      </Section>

      <Section title="Forms">
        <p className="text-small text-fg-muted">
          Switches, checkboxes, radios, focus and links take the blue accent.{' '}
          <a href="/design" className="text-accent-fg hover:underline">
            A link in body text
          </a>
          .
        </p>
        <div className="grid gap-5 md:grid-cols-2">
          <div>
            <Label htmlFor="ds-input">Input</Label>
            <Input id="ds-input" placeholder="Placeholder" />
          </div>
          <div>
            <Label htmlFor="ds-select">Native select</Label>
            <NativeSelect id="ds-select" defaultValue="one">
              <NativeSelectOption value="one">One</NativeSelectOption>
              <NativeSelectOption value="two">Two</NativeSelectOption>
            </NativeSelect>
          </div>
          <div className="md:col-span-2">
            <Label htmlFor="ds-textarea">Textarea</Label>
            <Textarea id="ds-textarea" placeholder="Placeholder" />
          </div>
          <div className="flex items-center gap-3">
            <Switch id="ds-switch" defaultChecked />
            <Label htmlFor="ds-switch" className="mb-0">
              Switch
            </Label>
          </div>
          <div className="flex items-center gap-3">
            <Checkbox id="ds-check" defaultChecked />
            <Label htmlFor="ds-check" className="mb-0">
              Checkbox
            </Label>
          </div>
          <RadioGroup defaultValue="a" className="md:col-span-2">
            <div className="flex items-center gap-3">
              <RadioGroupItem id="ds-radio-a" value="a" />
              <Label htmlFor="ds-radio-a" className="mb-0">
                Radio
              </Label>
            </div>
            <div className="flex items-center gap-3">
              <RadioGroupItem id="ds-radio-b" value="b" />
              <Label htmlFor="ds-radio-b" className="mb-0">
                Another radio
              </Label>
            </div>
          </RadioGroup>
        </div>
        <Separator />
        <FormSpecimens />
        <Separator />
        <div className="flex flex-col gap-4">
          <FormRow
            htmlFor="ds-form-row-name"
            label="Project name"
            required
            hint="Shown in the sidebar and issue keys."
          >
            <Input id="ds-form-row-name" defaultValue="Console design system" />
          </FormRow>
          <FormRow label="Visibility">
            <FormRowGroup>
              <Input
                aria-label="Key"
                defaultValue="PROJ"
                className="w-28 font-mono"
              />
              <NativeSelect aria-label="Status" defaultValue="active">
                <NativeSelectOption value="active">Active</NativeSelectOption>
                <NativeSelectOption value="paused">Paused</NativeSelectOption>
              </NativeSelect>
            </FormRowGroup>
          </FormRow>
        </div>
      </Section>

      <Section title="Callouts">
        <div className="grid gap-4 md:grid-cols-2">
          <Callout
            label="Suggested"
            action={<Button variant="outline">Review</Button>}
          >
            A callout takes a tone, amber by default.
          </Callout>
          <Callout tone="negative" label="Not saved">
            A failure uses pink.
          </Callout>
          <Callout tone="info" variant="white" label="Raised">
            The white variant sits on a card surface with a hairline edge.
          </Callout>
        </div>
      </Section>

      <Section title="Empty and loading">
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Home />
            </EmptyMedia>
            <EmptyTitle>Nothing here yet</EmptyTitle>
            <EmptyDescription>Quiet by design</EmptyDescription>
          </EmptyHeader>
        </Empty>
        <div className="flex flex-col gap-2">
          <Skeleton className="h-[52px] w-full" />
          <Skeleton className="h-[52px] w-full" />
        </div>
      </Section>

      <Section title="Overlays">
        <OverlaySpecimens />
      </Section>

      <Section title="Data, layout and navigation">
        <DataLayoutSpecimens />
      </Section>

      <Section title="Insights">
        <InsightSpecimens />
      </Section>
    </Page>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle role="heading" aria-level={2}>
          {title}
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">{children}</CardContent>
    </Card>
  )
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <span className="text-small text-fg-muted">{label}</span>
      <div className="flex flex-wrap items-center gap-3">{children}</div>
    </div>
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
