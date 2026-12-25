import type { ReactNode } from 'react'
import type {
  CatalogDto,
  DiscoveryDraftResultDto,
  SelectionDto,
  SelectionPreviewDto,
} from '@876/projects/delivery-library'
import type { DeliveryLibraryEngagementOption } from './data/delivery-library-loaders'
import { formatMoneyOrUnpriced } from '@/features/finance/format-money'
import {
  PageDescription,
  PageHeader,
  PageTitle,
} from '@/design-system/layout/page'
import {
  deliveryLibraryHref,
  deliveryLibrarySelectHref,
  deliveryLibrarySelectionHref,
  formatCapabilityKind,
  projectDetailHref,
} from './constants'
import {
  CommitShaBadge,
  D08DraftBanner,
  DeliveryLibrarySubnav,
  type FormAction,
  INPUT_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
} from './shared'
import {
  type CatalogSelectionPreview,
  type SelectionPick,
  selectableCapabilities,
} from './selection-preview'
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '@/design-system/data/table'
import { GuardedForm } from '@/design-system/adaptive/form/guarded-form'

export type SelectionPickerValues = {
  engagementId?: string
  offeringId?: string
  inquiry?: string
  picks: SelectionPick[]
}

export type SelectionPickerViewProps = {
  catalog: CatalogDto
  values: SelectionPickerValues
  engagements: readonly DeliveryLibraryEngagementOption[]
  customersEnabled: boolean
  preview: CatalogSelectionPreview | null
  existingSelections?: readonly SelectionDto[]
  discoveryDraft?: DiscoveryDraftResultDto | null
  discoveryError?: string
  onCreateSelection: FormAction
}

const LABEL = 'space-y-1 text-xs text-muted-foreground'

function EngagementField({
  engagements,
  value,
  customersEnabled,
}: {
  engagements: readonly DeliveryLibraryEngagementOption[]
  value?: string
  customersEnabled: boolean
}): ReactNode {
  if (engagements.length === 0) {
    return (
      <label className={LABEL}>
        Engagement ID
        <input
          name="engagementId"
          required
          defaultValue={value}
          className={`${INPUT_CLASS} w-full`}
          aria-describedby="engagement-help"
        />
        <span id="engagement-help" className="block">
          {customersEnabled
            ? 'No engagements were found. Create one in Customers first, then enter its ID.'
            : 'The Customers module is not available, so enter the engagement ID directly.'}
        </span>
      </label>
    )
  }
  return (
    <label className={LABEL}>
      Engagement
      <select
        name="engagementId"
        required
        defaultValue={value ?? ''}
        className={`${INPUT_CLASS} w-full`}
      >
        <option value="" disabled>
          Choose an engagement
        </option>
        {engagements.map((engagement) => (
          <option key={engagement.id} value={engagement.id}>
            {engagement.key} · {engagement.name}
          </option>
        ))}
      </select>
    </label>
  )
}

function PriceTotals({
  totals,
}: {
  totals: ReadonlyArray<{ currency: string; amount: string }>
}): ReactNode {
  if (totals.length === 0) {
    return <span className="text-muted-foreground">Unpriced</span>
  }
  return (
    <>
      {totals.map((total) => (
        <span
          key={total.currency}
          className="font-semibold"
          data-testid={`preview-total-${total.currency}`}
        >
          {formatMoneyOrUnpriced(total.amount, total.currency)}
        </span>
      ))}
    </>
  )
}

export function PreviewTable({
  lines,
  unpricedNames,
  totals,
}: {
  lines: ReadonlyArray<{
    capabilityName: string
    itemName: string | null
    pricing: string
    unitLabel: string | null
    quantity: number
    unitAmount: string | null
    currency: string | null
    lineAmount: string | null
  }>
  unpricedNames: readonly string[]
  totals: ReadonlyArray<{ currency: string; amount: string }>
}): ReactNode {
  return (
    <div className="space-y-2" data-testid="price-preview">
      <p className="text-muted-foreground text-xs">
        Prices are read from Billing now. The quote draft uses these same
        Billing items.
      </p>
      <div className="overflow-x-auto rounded border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Capability</TableHead>
              <TableHead>Billing item</TableHead>
              <TableHead>Quantity</TableHead>
              <TableHead>Unit price</TableHead>
              <TableHead>Line total</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {lines.map((line, index) => (
              <TableRow key={`${line.capabilityName}-${index}`}>
                <TableCell className="whitespace-normal">
                  {line.capabilityName}
                </TableCell>
                <TableCell className="text-muted-foreground whitespace-normal">
                  {line.itemName ?? '—'}
                </TableCell>
                <TableCell className="whitespace-normal">
                  {line.quantity}
                  {line.pricing === 'per_unit' && line.unitLabel
                    ? ` ${line.unitLabel}`
                    : ''}
                </TableCell>
                <TableCell className="whitespace-normal">
                  {formatMoneyOrUnpriced(
                    line.unitAmount,
                    line.currency ?? 'USD'
                  )}
                </TableCell>
                <TableCell className="whitespace-normal">
                  {formatMoneyOrUnpriced(
                    line.lineAmount,
                    line.currency ?? 'USD'
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
          <TableFooter>
            <TableRow>
              <TableCell
                colSpan={4}
                className="text-muted-foreground text-right text-xs whitespace-normal"
              >
                Total
              </TableCell>
              <TableCell className="whitespace-normal">
                <PriceTotals totals={totals} />
              </TableCell>
            </TableRow>
          </TableFooter>
        </Table>
      </div>
      {unpricedNames.length > 0 ? (
        <p
          role="status"
          data-testid="preview-unpriced"
          className="text-warn-fg text-xs"
        >
          No price link yet for: {unpricedNames.join(', ')}. They will not
          appear on the quote.
        </p>
      ) : null}
    </div>
  )
}

function DiscoveryPanel({
  draft,
  error,
}: {
  draft?: DiscoveryDraftResultDto | null
  error?: string
}): ReactNode {
  if (error) {
    return (
      <p
        role="alert"
        data-testid="discovery-error"
        className="text-destructive text-xs"
      >
        Discovery questions are unavailable: {error}
      </p>
    )
  }
  if (!draft) return null
  return (
    <section
      data-testid="discovery-draft"
      className="space-y-3 rounded border p-4"
    >
      <D08DraftBanner />
      <h2 className="text-sm font-semibold">Discovery questions (draft)</h2>
      <ul className="space-y-2 text-sm">
        {draft.questions.map((question) => (
          <li key={question.topic}>
            <p className="font-medium">{question.question}</p>
            <p className="text-muted-foreground text-xs">
              Why it matters: {question.whyItMatters}
            </p>
          </li>
        ))}
      </ul>
      {draft.assumptionsToConfirm.length > 0 ? (
        <div>
          <h3 className="text-muted-foreground text-xs font-semibold uppercase">
            Assumptions to confirm
          </h3>
          <ul className="list-disc pl-5 text-sm">
            {draft.assumptionsToConfirm.map((assumption) => (
              <li key={assumption}>{assumption}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  )
}

function OfferingChooser({
  catalog,
  values,
  engagements,
  customersEnabled,
}: Pick<
  SelectionPickerViewProps,
  'catalog' | 'values' | 'engagements' | 'customersEnabled'
>): ReactNode {
  const offerings = catalog.offerings.filter(
    (offering) => offering.status === 'active'
  )
  return (
    <GuardedForm
      method="get"
      action={deliveryLibrarySelectHref()}
      data-testid="choose-offering-form"
      className="grid gap-3 rounded border p-4 sm:grid-cols-2"
    >
      <h2 className="text-sm font-semibold sm:col-span-2">
        1. Engagement and offering
      </h2>
      <EngagementField
        engagements={engagements}
        value={values.engagementId}
        customersEnabled={customersEnabled}
      />
      <label className={LABEL}>
        Offering
        <select
          name="offeringId"
          required
          defaultValue={values.offeringId ?? ''}
          className={`${INPUT_CLASS} w-full`}
        >
          <option value="" disabled>
            Choose an offering
          </option>
          {offerings.map((offering) => (
            <option key={offering.id} value={offering.id}>
              {offering.name}
            </option>
          ))}
        </select>
      </label>
      <label className={`${LABEL} sm:col-span-2`}>
        What the client asked for (optional, used for draft discovery questions)
        <textarea
          name="inquiry"
          rows={2}
          defaultValue={values.inquiry}
          className={`${INPUT_CLASS} w-full`}
        />
      </label>
      <div className="sm:col-span-2">
        <button type="submit" className={SECONDARY_BUTTON_CLASS}>
          Continue
        </button>
      </div>
    </GuardedForm>
  )
}

export function SelectionPickerView({
  catalog,
  values,
  engagements,
  customersEnabled,
  preview,
  existingSelections = [],
  discoveryDraft,
  discoveryError,
  onCreateSelection,
}: SelectionPickerViewProps): ReactNode {
  const offering = catalog.offerings.find(
    (item) => item.id === values.offeringId
  )
  const capabilities = offering
    ? selectableCapabilities(offering, catalog.sharedCapabilities)
    : []
  const pickQuantity = new Map(
    values.picks.map((pick) => [pick.capabilityId, pick.quantity])
  )
  const active = catalog.offerings.filter((item) => item.status === 'active')

  return (
    <div className="space-y-6" data-testid="selection-picker-view">
      <DeliveryLibrarySubnav active="select" />
      <PageHeader>
        <PageTitle>Pick services for an engagement</PageTitle>
        <PageDescription>
          Choose an offering and its capabilities, check the Billing price, then
          save the selection. A person confirms it before any requirements or
          quote draft are generated.
        </PageDescription>
      </PageHeader>

      {active.length === 0 ? (
        <div
          data-testid="picker-empty"
          className="text-muted-foreground rounded border border-dashed p-6 text-sm"
        >
          <p className="text-foreground font-medium">
            There is nothing to pick yet
          </p>
          <p className="mt-1">
            The catalog has no active offerings.{' '}
            <a href={deliveryLibraryHref()} className="underline">
              Open the service catalog
            </a>{' '}
            to load the starter catalog or add an offering.
          </p>
        </div>
      ) : (
        <OfferingChooser
          catalog={catalog}
          values={values}
          engagements={engagements}
          customersEnabled={customersEnabled}
        />
      )}

      {existingSelections.length > 0 ? (
        <section
          data-testid="existing-selections"
          className="space-y-2 rounded border p-4"
        >
          <h2 className="text-sm font-semibold">
            Selections for this engagement
          </h2>
          <ul className="space-y-1 text-sm">
            {existingSelections.map((selection) => (
              <li key={selection.id}>
                <a
                  href={deliveryLibrarySelectionHref(selection.id)}
                  className="underline"
                >
                  {selection.id}
                </a>{' '}
                <span className="text-muted-foreground text-xs">
                  {selection.status}
                </span>
              </li>
            ))}
          </ul>
          <p className="text-muted-foreground text-xs">
            Saving a different selection for an engagement that already has
            generated requirements creates a change order. It never edits the
            approved baseline.
          </p>
        </section>
      ) : null}

      {offering && values.engagementId ? (
        <>
          <GuardedForm
            method="get"
            action={deliveryLibrarySelectHref()}
            data-testid="choose-capabilities-form"
            className="space-y-3 rounded border p-4"
          >
            <h2 className="text-sm font-semibold">
              2. Capabilities for {offering.name}
            </h2>
            <input
              type="hidden"
              name="engagementId"
              value={values.engagementId}
            />
            <input type="hidden" name="offeringId" value={offering.id} />
            {values.inquiry ? (
              <input type="hidden" name="inquiry" value={values.inquiry} />
            ) : null}
            <ul className="divide-y">
              {capabilities.map((capability) => {
                const isBase = capability.id === offering.baseCapabilityId
                const picked = isBase || pickQuantity.has(capability.id)
                const perUnit = capability.prices.find(
                  (price) => price.pricing === 'per_unit'
                )
                return (
                  <li
                    key={capability.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-2"
                  >
                    <label className="flex min-w-0 flex-1 items-start gap-2 text-sm">
                      <input
                        type="checkbox"
                        name="cap"
                        value={capability.id}
                        defaultChecked={picked}
                        disabled={isBase}
                        data-testid={`pick-${capability.id}`}
                      />
                      <span>
                        <span className="font-medium">{capability.name}</span>{' '}
                        <span className="bg-muted text-muted-foreground rounded px-1.5 py-0.5 text-xs">
                          {formatCapabilityKind(capability.kind)}
                        </span>
                        <span className="text-muted-foreground block text-xs">
                          {capability.description}
                        </span>
                      </span>
                    </label>
                    {isBase ? (
                      <input type="hidden" name="cap" value={capability.id} />
                    ) : null}
                    {perUnit ? (
                      <label className={LABEL}>
                        Quantity ({perUnit.unitLabel})
                        <input
                          name={`qty_${capability.id}`}
                          type="number"
                          min={1}
                          defaultValue={pickQuantity.get(capability.id) ?? 1}
                          className={`${INPUT_CLASS} w-24`}
                        />
                      </label>
                    ) : null}
                  </li>
                )
              })}
            </ul>
            <button
              type="submit"
              className={SECONDARY_BUTTON_CLASS}
              data-testid="preview-prices"
            >
              Preview prices
            </button>
          </GuardedForm>

          {preview ? (
            <section
              className="space-y-3 rounded border p-4"
              data-testid="selection-preview"
            >
              <h2 className="text-sm font-semibold">
                3. Price preview and save
              </h2>
              <PreviewTable
                lines={preview.lines}
                unpricedNames={preview.unpricedCapabilityIds.map(
                  (id) =>
                    capabilities.find((item) => item.id === id)?.name ?? id
                )}
                totals={preview.totalsByCurrency}
              />
              <form
                action={onCreateSelection}
                data-testid="create-selection-form"
              >
                <input
                  type="hidden"
                  name="engagementId"
                  value={values.engagementId}
                />
                <input type="hidden" name="offeringId" value={offering.id} />
                {preview.picks.map((pick) => (
                  <span key={pick.capabilityId}>
                    <input type="hidden" name="cap" value={pick.capabilityId} />
                    <input
                      type="hidden"
                      name={`qty_${pick.capabilityId}`}
                      value={pick.quantity}
                    />
                  </span>
                ))}
                <button type="submit" className={PRIMARY_BUTTON_CLASS}>
                  Save selection
                </button>
              </form>
            </section>
          ) : null}

          <DiscoveryPanel draft={discoveryDraft} error={discoveryError} />
        </>
      ) : null}
    </div>
  )
}

export type SelectionDetailViewProps = {
  selection: SelectionDto
  offeringName: string
  capabilityNames: Readonly<Record<string, string>>
  preview: SelectionPreviewDto | null
  previewError?: string
  onGenerate: FormAction
}

export function SelectionDetailView({
  selection,
  offeringName,
  capabilityNames,
  preview,
  previewError,
  onGenerate,
}: SelectionDetailViewProps): ReactNode {
  const generated = selection.generated
  return (
    <div className="space-y-6" data-testid="selection-detail-view">
      <DeliveryLibrarySubnav active="select" />
      <PageHeader>
        <a
          href={deliveryLibrarySelectHref({
            engagementId: selection.engagementId,
            offeringId: selection.offeringId,
          })}
          className="text-muted-foreground text-xs hover:underline"
        >
          ← Pick services
        </a>
        <PageTitle>Selection for {offeringName}</PageTitle>
        <p className="text-muted-foreground text-xs">
          Engagement <span className="font-mono">{selection.engagementId}</span>{' '}
          · <span data-testid="selection-status">{selection.status}</span>
        </p>
      </PageHeader>

      <section
        className="space-y-2 rounded border p-4"
        data-testid="selection-capabilities"
      >
        <h2 className="text-sm font-semibold">Selected capabilities</h2>
        <ul className="space-y-1 text-sm">
          {selection.capabilities.map((entry) => (
            <li key={entry.capabilityId}>
              {capabilityNames[entry.capabilityId] ?? entry.capabilityId}
              {entry.quantity > 1 ? ` × ${entry.quantity}` : ''}
            </li>
          ))}
        </ul>
      </section>

      {previewError ? (
        <p
          role="alert"
          data-testid="preview-error"
          className="text-destructive text-sm"
        >
          The price preview is unavailable: {previewError}
        </p>
      ) : preview ? (
        <PreviewTable
          lines={preview.lines}
          unpricedNames={preview.unpricedCapabilityIds.map(
            (id) => capabilityNames[id] ?? id
          )}
          totals={preview.totalsByCurrency}
        />
      ) : null}

      <section
        className="space-y-3 rounded border p-4"
        data-testid="selection-pins"
      >
        <h2 className="text-sm font-semibold">Recorded library pins</h2>
        {selection.starters.length === 0 ? (
          <p className="text-muted-foreground text-xs">
            No starters are linked to the selected capabilities.
          </p>
        ) : (
          <ul className="space-y-1 text-xs">
            {selection.starters.map((starter) => (
              <li
                key={`${starter.capabilityId}:${starter.path}`}
                className="flex flex-wrap items-center gap-2"
              >
                <span className="font-mono">{starter.path}</span>
                <CommitShaBadge sha={starter.commitSha} />
              </li>
            ))}
          </ul>
        )}
      </section>

      {selection.status === 'selected' ? (
        <section
          className="space-y-2 rounded border p-4"
          data-testid="generate-section"
        >
          <D08DraftBanner message="Generation creates draft requirements, a draft scope baseline and a draft quote. A person approves each before work starts." />
          <p className="text-muted-foreground text-xs">
            If this engagement already has generated requirements, this creates
            a change order. The approved baseline is never edited.
          </p>
          <form
            action={onGenerate}
            data-testid="generate-selection-form"
            className="flex flex-wrap items-end gap-2"
          >
            <label className={LABEL}>
              New project name (only if the engagement has no project)
              <input
                name="projectName"
                maxLength={120}
                className={INPUT_CLASS}
              />
            </label>
            <button type="submit" className={PRIMARY_BUTTON_CLASS}>
              Generate requirements and quote draft
            </button>
          </form>
        </section>
      ) : null}

      {generated ? (
        <section
          className="space-y-3 rounded border p-4"
          data-testid="generation-result"
        >
          <h2 className="text-sm font-semibold">
            {selection.changeOrderId
              ? 'Change order created'
              : 'Requirements generated'}
          </h2>
          <dl className="grid gap-2 text-sm sm:grid-cols-2">
            {selection.projectId ? (
              <div>
                <dt className="text-muted-foreground text-xs">Project</dt>
                <dd>
                  <a
                    href={projectDetailHref(selection.projectId)}
                    data-testid="generated-project-link"
                    className="underline"
                  >
                    {selection.projectId}
                  </a>
                </dd>
              </div>
            ) : null}
            <div>
              <dt className="text-muted-foreground text-xs">
                Goals / requirement issues
              </dt>
              <dd>
                {generated.goals.length} / {generated.issues.length}
              </dd>
            </div>
            {selection.baselineId ? (
              <div>
                <dt className="text-muted-foreground text-xs">
                  Scope baseline
                </dt>
                <dd className="font-mono">{selection.baselineId}</dd>
              </div>
            ) : null}
            {selection.quoteId ? (
              <div>
                <dt className="text-muted-foreground text-xs">Quote draft</dt>
                <dd className="font-mono">{selection.quoteId}</dd>
              </div>
            ) : null}
            {selection.changeOrderId ? (
              <div>
                <dt className="text-muted-foreground text-xs">Change order</dt>
                <dd className="font-mono" data-testid="generated-change-order">
                  {selection.changeOrderId}
                </dd>
              </div>
            ) : null}
          </dl>
          <ul className="space-y-1 text-sm">
            {generated.issues.map((issue) => (
              <li key={issue.issueId}>
                <span className="font-mono text-xs">{issue.identifier}</span>{' '}
                {issue.title}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  )
}
