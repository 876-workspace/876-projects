import { describe, expect, it } from 'vitest'

import { mapLinearCsv } from '../mappers/linear-csv.js'
import { buildPreviewRows } from '../imports.service.js'

describe('mapLinearCsv', () => {
  it('rejects rows without a source ID so retries cannot create duplicates', () => {
    const result = mapLinearCsv('ID,Title\n,Ship\n')
    expect(result.rowErrors).toEqual([{ rowIndex: 0, message: 'Linear issue ID is required.' }])
  })

  it('retains the source URL when the export contains one', () => {
    const result = mapLinearCsv('ID,Title,URL\nENG-1,Ship,https://linear.app/acme/issue/ENG-1\n')
    expect(result.bundle.rows[0]).toMatchObject({ workItem: {
      linear: { sourceUrl: 'https://linear.app/acme/issue/ENG-1' },
    } })
  })
  it('maps Linear CSV rows including milestones to Goal names', () => {
    const csv = [
      'ID,Team,Title,Description,Status,Estimate,Priority,Project ID,Project,Project Milestone ID,Project Milestone,Labels,Due Date,Custom Column',
      'ENG-101,ENG,Ship dependency graph,Add DAG validation,In Progress,5,High,prj_alpha,Alpha,ms_phase_1,Phase 1,"backend, graph",2026-11-15,extra',
      'ENG-102,ENG,Polish cadence banner,,Todo,2,No priority,prj_alpha,Alpha,,Phase 2,frontend,,val',
    ].join('\n')

    const result = mapLinearCsv(csv)

    expect(result.rowErrors).toEqual([])
    expect(result.unmappedFields).toEqual(['Custom Column'])
    expect(result.notes).toContain(
      'Linear project milestones map to 876 Goals, found or created by name in the target Project (goalName).'
    )
    expect(result.bundle.rows).toHaveLength(2)

    expect(result.bundle.rows[0]).toEqual({
      kind: 'work-item',
      workItem: expect.objectContaining({
        title: 'Ship dependency graph',
        description: 'Add DAG validation',
        status: 'in-progress',
        priority: 'high',
        goalName: 'Phase 1',
        dueDate: Math.floor(Date.parse('2026-11-15') / 1000),
        estimate: 5,
        labels: ['backend', 'graph'],
        externalRef: 'ENG-101',
        linear: expect.objectContaining({
          teamKey: 'ENG',
          projectId: 'prj_alpha',
        }),
      }),
    })

    expect(result.bundle.rows[1]).toEqual({
      kind: 'work-item',
      workItem: expect.objectContaining({
        title: 'Polish cadence banner',
        description: null,
        status: 'todo',
        priority: 'none',
        goalName: 'Phase 2',
        dueDate: null,
        estimate: 2,
        labels: ['frontend'],
        externalRef: 'ENG-102',
        linear: expect.objectContaining({
          teamKey: 'ENG',
          projectName: 'Alpha',
        }),
      }),
    })
  })

  it('retains source values for five issues, including a closed child', () => {
    const csv = [
      'ID,Team,Title,Status,Priority,Creator,Assignee,Labels,Cycle Number,Cycle Name,Cycle Start,Cycle End,Created,Started,Completed,Canceled,Parent issue,Project ID,Project,Project Milestone ID,Project Milestone,Due Date',
      'ENG-1,ENG,Parent,Todo,0,a@example.com,b@example.com,"api, urgent",2,Sprint 2,2026-01-01,2026-01-14,2025-12-01,,,,,p1,App,m1,Launch,2026-02-01',
      'ENG-2,ENG,Child,Done,1,a@example.com,b@example.com,api,2,Sprint 2,,,2025-12-02,2025-12-03,2025-12-04,,ENG-1,p1,App,m1,Launch,',
      'ENG-3,ENG,Third,Todo,2,,,,,,,,,,,,,,,,',
      'ENG-4,ENG,Fourth,Todo,3,,,,,,,,,,,,,,,,',
      'ENG-5,ENG,Fifth,Canceled,4,,,,,,,,,,,2025-12-05,,,,,',
    ].join('\n')
    const result = mapLinearCsv(csv)
    expect(result.unmappedFields).toEqual([])
    expect(result.bundle.rows).toHaveLength(5)
    const items = result.bundle.rows.map((row) =>
      row.kind === 'work-item' ? row.workItem : null
    )
    expect(items.map((item) => item?.priority)).toEqual([
      'none',
      'urgent',
      'high',
      'medium',
      'low',
    ])
    expect(items[0]).toMatchObject({
      labels: ['api', 'urgent'],
      goalName: 'Launch',
      linear: {
        teamKey: 'ENG',
        assignee: 'b@example.com',
        cycleNumber: '2',
        projectId: 'p1',
        milestoneId: 'm1',
      },
    })
    expect(items[1]).toMatchObject({
      status: 'done',
      linear: {
        parentRef: 'ENG-1',
        completedAt: Math.floor(Date.parse('2025-12-04') / 1000),
      },
    })
  })

  it('records a row error when Title is missing and drops unrecognized priorities with a note', () => {
    const csv = [
      'ID,Title,Priority',
      'ENG-201,,Urgent',
      'ENG-202,Valid row,P99',
    ].join('\n')

    const result = mapLinearCsv(csv)

    expect(result.rowErrors).toEqual([
      { rowIndex: 0, message: 'Title is required.' },
    ])
    expect(result.bundle.rows).toHaveLength(2)
    expect(result.bundle.rows[1]?.kind).toBe('work-item')
    if (result.bundle.rows[1]?.kind === 'work-item') {
      expect(result.bundle.rows[1].workItem.priority).toBeNull()
    }
    expect(result.notes).toContain(
      "Row 1: Linear priority 'P99' is not recognized and was dropped."
    )
    const preview = buildPreviewRows(
      result.bundle.rows,
      0,
      null,
      new Map([[0, ['Title is required.']]])
    )
    expect(preview.map(({ title, valid }) => ({ title, valid }))).toEqual([
      { title: '', valid: false },
      { title: 'Valid row', valid: true },
    ])
  })
})
