import { describe, expect, it, vi } from 'vitest'

import type { DelegationApi } from '../daemon/delegations.js'
import { commandLabels } from './labels.js'

function setup() {
  const lines: string[] = []
  const label = { id: 'lbl_1', name: 'Review' }
  const envelope = { data: [label], object: 'list' }
  const tombstone = { id: 'lbl_1', object: 'label', deleted: true }
  const list = vi.fn().mockResolvedValue({ data: envelope, error: null })
  const update = vi.fn().mockResolvedValue({ data: label, error: null })
  const remove = vi.fn().mockResolvedValue({ data: tombstone, error: null })
  const api = {
    organizationId: 'org_1',
    projects: { labels: { list, update, delete: remove } },
  } as unknown as DelegationApi
  const run = (...args: string[]) =>
    commandLabels(args, {
      homeDir: '/nonexistent',
      api,
      out: { log: (line) => lines.push(line) },
    })
  return { lines, label, envelope, tombstone, list, update, remove, run }
}

describe('labels operator commands', () => {
  it('lists organization label IDs and names', async () => {
    const g = setup()
    expect(await g.run('list')).toBe(0)
    expect(g.list).toHaveBeenCalledExactlyOnceWith('org_1')
    expect(g.lines).toEqual(['lbl_1 Review'])
  })

  it('returns the unmodified list envelope in JSON mode and reports empty lists', async () => {
    const g = setup()
    expect(await g.run('list', '--json')).toBe(0)
    expect(JSON.parse(g.lines[0]!)).toEqual(g.envelope)
    g.list.mockResolvedValueOnce({
      data: { ...g.envelope, data: [] },
      error: null,
    })
    expect(await g.run('list')).toBe(0)
    expect(g.lines.at(-1)).toBe('No labels found.')
  })

  it('updates only the requested fields and supports explicit clearing', async () => {
    const g = setup()
    expect(
      await g.run(
        'update',
        'lbl_1',
        '--name',
        ' Review ',
        '--description',
        'null',
        '--parent-id',
        'null',
        '--is-group',
        'false',
        '--json'
      )
    ).toBe(0)
    expect(g.update).toHaveBeenCalledExactlyOnceWith('org_1', 'lbl_1', {
      name: 'Review',
      description: null,
      parentId: null,
      isGroup: false,
    })
    expect(JSON.parse(g.lines[0]!)).toEqual(g.label)
  })

  it('rejects invalid label IDs and patches before writing', async () => {
    const g = setup()
    expect(await g.run('update', '--name', 'Review')).toBe(2)
    expect(await g.run('update', 'lbl_1')).toBe(2)
    expect(await g.run('update', 'lbl_1', '--name', ' ')).toBe(2)
    expect(await g.run('update', 'lbl_1', '--is-group', 'yes')).toBe(2)
    expect(await g.run('update', 'lbl_1', 'lbl_2', '--name', 'Review')).toBe(2)
    expect(await g.run('update', 'lbl_1', '--resolve', 'keep-latest')).toBe(2)
    expect(g.update).not.toHaveBeenCalled()
  })

  it('refuses deletion without explicit confirmation', async () => {
    const g = setup()
    expect(await g.run('delete', 'lbl_1')).toBe(2)
    expect(g.remove).not.toHaveBeenCalled()
    expect(g.lines.join('\n')).toContain('Run it again with --yes')
  })

  it('passes only the confirmed organization and label ID to deletion', async () => {
    const g = setup()
    expect(await g.run('delete', 'lbl_1', '--yes', '--json')).toBe(0)
    expect(g.remove).toHaveBeenCalledExactlyOnceWith('org_1', 'lbl_1')
    expect(JSON.parse(g.lines[0]!)).toEqual(g.tombstone)
  })

  it('returns a failing exit code and preserves an SDK conflict message', async () => {
    const g = setup()
    g.update.mockResolvedValueOnce({
      data: null,
      error: { message: 'This group already has an assigned label.' },
    })
    expect(await g.run('update', 'lbl_1', '--parent-id', 'lbl_group')).toBe(1)
    expect(g.lines).toEqual(['This group already has an assigned label.'])
  })
})
