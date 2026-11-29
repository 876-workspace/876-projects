'use client'

import {
  ISSUE_DISPLAY_GROUPS,
  ISSUE_DISPLAY_GROUP_LABELS,
  ISSUE_DISPLAY_ORDER_LABELS,
  ISSUE_DISPLAY_PROPERTIES,
  ISSUE_DISPLAY_PROPERTIES_LABELS,
  ISSUE_ORDERS,
  encodeIssueDisplayParam,
  type IssueDisplayGroup,
  type IssueDisplayProperty,
  type IssueDisplayState,
  type IssueOrder,
} from '@876/projects/contracts'
import { useRouter, useSearchParams } from 'next/navigation'
import { useEffect, type ReactNode } from 'react'

import {
  ProjectsPopover,
  ProjectsPopoverContent,
  ProjectsPopoverTrigger,
} from '@/design-system/overlays/projects-popover'
import {
  ProjectsSheet,
  ProjectsSheetContent,
  ProjectsSheetTitle,
  ProjectsSheetTrigger,
} from '@/design-system/overlays/projects-sheet'
import { ProjectsNativeSelect } from '@/design-system/primitives/projects-native-select'

import {
  displayStatesEqual,
  loadIssueDisplayPreference,
  saveIssueDisplayPreference,
} from '../issue-display.js'
import { projectsToolbarTriggerClass } from './toolbar-trigger.js'

type Props = {
  action: '/issues' | '/board'
  display: IssueDisplayState
  orgId?: string
  userId?: string
  allowUngrouped?: boolean
}

export function IssueDisplayMenu({
  action,
  display,
  orgId,
  userId,
  allowUngrouped = true,
}: Props) {
  const router = useRouter()
  const searchParams = useSearchParams()

  useEffect(() => {
    if (!orgId || !userId) return
    if (searchParams.get('d')) return
    if (
      searchParams.get('group') ||
      searchParams.get('order') ||
      searchParams.get('f')
    )
      return
    const stored = loadIssueDisplayPreference(orgId, userId)
    if (!stored || displayStatesEqual(stored, display)) return
    const params = new URLSearchParams(searchParams.toString())
    params.set('d', encodeIssueDisplayParam(stored))
    if (stored.group === 'none') params.delete('group')
    else params.set('group', stored.group)
    if (stored.order === 'updated') params.delete('order')
    else params.set('order', stored.order)
    const query = params.toString()
    router.replace(query ? `${action}?${query}` : action)
  }, [action, display, orgId, router, searchParams, userId])

  function update(next: IssueDisplayState) {
    saveIssueDisplayPreference(orgId, userId, next)
    const params = new URLSearchParams(searchParams.toString())
    params.delete('after')
    params.delete('before')
    params.set('d', encodeIssueDisplayParam(next))
    if (next.group === 'none') params.delete('group')
    else params.set('group', next.group)
    if (next.order === 'updated') params.delete('order')
    else params.set('order', next.order)
    const query = params.toString()
    router.push(query ? `${action}?${query}` : action)
  }

  function toggleProperty(property: IssueDisplayProperty) {
    const selected = new Set(display.properties)
    if (selected.has(property)) selected.delete(property)
    else selected.add(property)
    if (selected.size === 0) return
    update({
      ...display,
      properties: ISSUE_DISPLAY_PROPERTIES.filter((entry) =>
        selected.has(entry)
      ),
    })
  }

  const fields = (
    <DisplayFields
      display={display}
      allowUngrouped={allowUngrouped}
      onToggleProperty={toggleProperty}
      onGroupChange={(group) => update({ ...display, group })}
      onOrderChange={(order) => update({ ...display, order })}
      onShowSubIssuesChange={(showSubIssues) =>
        update({ ...display, showSubIssues })
      }
      onShowEmptyGroupsChange={(showEmptyGroups) =>
        update({ ...display, showEmptyGroups })
      }
    />
  )

  return (
    <>
      <div className="hidden sm:block">
        <ProjectsPopover>
          <ProjectsPopoverTrigger className={projectsToolbarTriggerClass()}>
            Display
          </ProjectsPopoverTrigger>
          <ProjectsPopoverContent align="start" className="w-72">
            {fields}
          </ProjectsPopoverContent>
        </ProjectsPopover>
      </div>
      <div className="sm:hidden">
        <ProjectsSheet>
          <ProjectsSheetTrigger className={projectsToolbarTriggerClass()}>
            Display
          </ProjectsSheetTrigger>
          <ProjectsSheetContent
            side="bottom"
            className="max-h-[85svh] overflow-y-auto"
          >
            <ProjectsSheetTitle>Display</ProjectsSheetTitle>
            <div className="mt-3">{fields}</div>
          </ProjectsSheetContent>
        </ProjectsSheet>
      </div>
    </>
  )
}

function DisplayFields({
  display,
  allowUngrouped,
  onToggleProperty,
  onGroupChange,
  onOrderChange,
  onShowSubIssuesChange,
  onShowEmptyGroupsChange,
}: {
  display: IssueDisplayState
  allowUngrouped: boolean
  onToggleProperty: (property: IssueDisplayProperty) => void
  onGroupChange: (group: IssueDisplayGroup) => void
  onOrderChange: (order: IssueOrder) => void
  onShowSubIssuesChange: (value: boolean) => void
  onShowEmptyGroupsChange: (value: boolean) => void
}) {
  const groupOptions = ISSUE_DISPLAY_GROUPS.filter(
    (group) => allowUngrouped || group !== 'none'
  )
  return (
    <div className="grid gap-4">
      <fieldset className="space-y-1.5">
        <legend className="text-fg-muted text-caption mb-1 font-medium">
          Properties
        </legend>
        {ISSUE_DISPLAY_PROPERTIES.map((property) => (
          <label key={property} className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="accent-primary size-4"
              checked={display.properties.includes(property)}
              onChange={() => onToggleProperty(property)}
            />
            {ISSUE_DISPLAY_PROPERTIES_LABELS[property]}
          </label>
        ))}
      </fieldset>

      <label className="block space-y-1">
        <span className="text-fg-muted text-caption font-medium">Grouping</span>
        <ProjectsNativeSelect
          value={display.group}
          onChange={(event) =>
            onGroupChange(event.target.value as IssueDisplayGroup)
          }
          className="w-full"
          aria-label="Grouping"
        >
          {groupOptions.map((group) => (
            <option key={group} value={group}>
              {ISSUE_DISPLAY_GROUP_LABELS[group]}
            </option>
          ))}
        </ProjectsNativeSelect>
      </label>

      <label className="block space-y-1">
        <span className="text-fg-muted text-caption font-medium">Ordering</span>
        <ProjectsNativeSelect
          value={display.order}
          onChange={(event) => onOrderChange(event.target.value as IssueOrder)}
          className="w-full"
          aria-label="Ordering"
        >
          {ISSUE_ORDERS.map((order) => (
            <option key={order} value={order}>
              {ISSUE_DISPLAY_ORDER_LABELS[order]}
            </option>
          ))}
        </ProjectsNativeSelect>
      </label>

      <DisplayToggle
        label="Show sub-issues"
        checked={display.showSubIssues}
        onChange={onShowSubIssuesChange}
      />
      <DisplayToggle
        label="Show empty groups"
        checked={display.showEmptyGroups}
        onChange={onShowEmptyGroupsChange}
      />
    </div>
  )
}

function DisplayToggle({
  label,
  checked,
  onChange,
}: {
  label: string
  checked: boolean
  onChange: (value: boolean) => void
}): ReactNode {
  return (
    <label className="flex items-center gap-2 text-sm">
      <input
        type="checkbox"
        className="accent-primary size-4"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      {label}
    </label>
  )
}
