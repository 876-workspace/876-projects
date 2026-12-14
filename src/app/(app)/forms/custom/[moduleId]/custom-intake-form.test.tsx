/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type {
  CustomModuleField,
  CustomModuleForm,
} from '@876/projects/contracts'
import { CustomIntakeForm, readIntakeField } from './custom-intake-form.js'

const api = vi.hoisted(() => vi.fn())
vi.mock('@/lib/client/request', () => ({ request: api }))
afterEach(() => {
  cleanup()
  api.mockReset()
})

function field(
  key: string,
  label: string,
  fieldType: string,
  extra = {}
): CustomModuleField {
  return {
    key,
    label,
    fieldType,
    moduleId: 'module',
    id: key,
    required: true,
    object: 'projects.custom-module-field',
    position: 0,
    options: null,
    createdAt: 0,
    updatedAt: 0,
    ...extra,
  }
}
const amount = field('amount', 'Amount', 'number')
const allowed = field('allowed', 'Allowed', 'boolean')
const intake: CustomModuleForm = {
  moduleId: 'module/1',
  form: {
    heading: 'New request',
    instructions: null,
    enabled: true,
    revision: '43cea32e-eac2-4d8e-9088-439013f299cf',
  },
  fields: [amount, allowed],
}

describe('Shareable record intake form', () => {
  it('submits typed answers with revision and nonce, without caller-selected ownership', async () => {
    api.mockResolvedValue({ data: { recordId: 'record' }, error: null })
    render(<CustomIntakeForm intake={intake} />)
    fireEvent.change(screen.getByLabelText('Record title (required)'), {
      target: { value: 'A request' },
    })
    fireEvent.change(screen.getByLabelText('Amount (required)'), {
      target: { value: '0' },
    })
    fireEvent.change(screen.getByLabelText('Allowed (required)'), {
      target: { value: 'false' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Submit response' }))
    expect(await screen.findByRole('status')).toBeTruthy()
    expect(api.mock.calls[0][0]).toBe(
      '/api/custom-modules/module%2F1/intake-form'
    )
    expect(JSON.parse(api.mock.calls[0][1].body)).toEqual({
      revision: intake.form.revision,
      nonce: expect.any(String),
      title: 'A request',
      fields: [
        { key: 'amount', value: 0 },
        { key: 'allowed', value: false },
      ],
    })
  })
  it('keeps the same nonce when it cannot confirm a response', async () => {
    api
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce({ data: { recordId: 'record' }, error: null })
    render(<CustomIntakeForm intake={{ ...intake, fields: [] }} />)
    fireEvent.change(screen.getByLabelText('Record title (required)'), {
      target: { value: 'Retry' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Submit response' }))
    expect(await screen.findByRole('alert')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Submit response' }))
    expect(await screen.findByRole('status')).toBeTruthy()
    expect(api.mock.calls[1][1].body).toEqual(api.mock.calls[0][1].body)
  })
  it('uses UTC date-only values and preserves a selected list', () => {
    const data = new FormData()
    data.set('property:date', '2026-12-14')
    data.append('property:labels', 'a')
    data.append('property:labels', 'b')
    expect(readIntakeField(field('date', 'Due', 'date'), data)).toBe(
      Date.parse('2026-12-14T00:00:00Z') / 1000
    )
    expect(
      readIntakeField(field('labels', 'Labels', 'multi-select'), data)
    ).toEqual(['a', 'b'])
  })
})
