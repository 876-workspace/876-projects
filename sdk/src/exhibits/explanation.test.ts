import { describe, expect, it } from 'vitest'
import {
  scenariosSchema,
  stepsSchema,
  tradeoffsSchema,
  sequenceSchema,
  dataSchemaSchema,
} from './schemas.js'
import { validateExhibits } from './catalog.js'

describe('explanation exhibits', () => {
  it('requires one outcome for every distinct complete scenario', () => {
    const data = {
      inputs: [
        {
          id: 'x',
          label: 'X',
          options: [
            { id: 'a', label: 'A' },
            { id: 'b', label: 'B' },
          ],
        },
      ],
      outcomes: [
        { when: { x: 'a' }, metrics: [{ label: 'Result', value: 1 }] },
        { when: { x: 'b' }, metrics: [{ label: 'Result', value: 2 }] },
      ],
    }
    expect(scenariosSchema.safeParse(data).success).toBe(true)
    expect(
      scenariosSchema.safeParse({
        ...data,
        outcomes: [data.outcomes[0], data.outcomes[0]],
      }).success
    ).toBe(false)
    expect(
      scenariosSchema.safeParse({ ...data, formula: 'x + 1' }).success
    ).toBe(false)
  })
  it('requires evidence for numeric scenario outcomes', () => {
    const block = {
      id: 'scenario',
      type: 'exhibit' as const,
      data: {
        exhibit: 'model.scenarios',
        version: 1,
        data: {
          inputs: [{ id: 'x', label: 'X', options: [{ id: 'a', label: 'A' }] }],
          outcomes: [
            { when: { x: 'a' }, metrics: [{ label: 'Result', value: 1 }] },
          ],
        },
      },
    }
    const doc = {
      schema: '876.richdoc' as const,
      version: 1 as const,
      blocks: [block],
    }
    expect(validateExhibits(doc)[0]?.code).toBe('exhibit/evidence-required')
    expect(
      validateExhibits({
        ...doc,
        blocks: [
          {
            ...block,
            data: {
              ...block.data,
              evidence: { kind: 'illustrative' as const },
            },
          },
        ],
      })
    ).toEqual([])
  })
  it('rejects invalid references and excess steps', () => {
    expect(
      stepsSchema.safeParse({
        steps: Array.from({ length: 13 }, () => ({ title: 'A', body: 'B' })),
      }).success
    ).toBe(false)
    expect(
      tradeoffsSchema.safeParse({
        criteria: [{ id: 'a', label: 'A' }],
        options: [
          { label: 'B', ratings: [{ criterion: 'b', rating: 'strong' }] },
        ],
      }).success
    ).toBe(false)
    expect(
      sequenceSchema.safeParse({
        actors: [{ id: 'a', label: 'A' }],
        messages: [{ from: 'a', to: 'b', label: 'B' }],
      }).success
    ).toBe(false)
    expect(
      dataSchemaSchema.safeParse({
        models: [
          { id: 'a', label: 'A', fields: [{ name: 'id', type: 'string' }] },
        ],
        relationships: [{ from: 'a', to: 'b' }],
      }).success
    ).toBe(false)
  })
})
