import { describe, expect, it } from 'vitest'

import { mapLinearCsv } from '../mappers/linear-csv.js'

describe('mapLinearCsv', () => {
  it('maps Linear CSV rows including milestones to Goals (goalId)', () => {
    const csv = [
      'ID,Team,Title,Description,Status,Estimate,Priority,Project ID,Project,Project Milestone ID,Project Milestone,Labels,Due Date,Custom Column',
      'ENG-101,ENG,Ship dependency graph,Add DAG validation,In Progress,5,High,prj_alpha,Alpha,ms_phase_1,Phase 1,"backend, graph",2026-11-15,extra',
      'ENG-102,ENG,Polish cadence banner,,Todo,2,No priority,prj_alpha,Alpha,,Phase 2,frontend,,val',
    ].join('\n')

    const result = mapLinearCsv(csv)

    expect(result.rowErrors).toEqual([])
    expect(result.unmappedFields).toEqual(['Custom Column'])
    expect(result.notes).toContain(
      'Linear project milestones map to 876 Goals (goalId).'
    )
    expect(result.bundle.rows).toHaveLength(2)

    expect(result.bundle.rows[0]).toEqual({
      kind: 'work-item',
      workItem: {
        title: 'Ship dependency graph',
        description: 'Add DAG validation',
        status: 'in-progress',
        priority: 'high',
        projectId: 'prj_alpha',
        projectKey: 'ENG',
        goalId: 'ms_phase_1',
        dueDate: Math.floor(Date.parse('2026-11-15') / 1000),
        estimate: 5,
        labels: ['backend', 'graph'],
        externalRef: 'ENG-101',
      },
    })

    expect(result.bundle.rows[1]).toEqual({
      kind: 'work-item',
      workItem: {
        title: 'Polish cadence banner',
        description: null,
        status: 'todo',
        priority: 'none',
        projectId: 'prj_alpha',
        projectKey: 'ENG',
        goalId: 'Phase 2',
        dueDate: null,
        estimate: 2,
        labels: ['frontend'],
        externalRef: 'ENG-102',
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
    expect(result.bundle.rows).toHaveLength(1)
    expect(result.bundle.rows[0]?.kind).toBe('work-item')
    if (result.bundle.rows[0]?.kind === 'work-item') {
      expect(result.bundle.rows[0].workItem.priority).toBeNull()
    }
    expect(result.notes).toContain(
      "Row 1: Linear priority 'P99' is not recognized and was dropped."
    )
  })
})
