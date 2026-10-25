import { afterEach, describe, expect, it } from 'vitest'
import { userEvent } from 'vitest/browser'
import {
  createRichDocSpikeDoc,
  createSequentialId,
  validateRichDoc,
} from '@876/projects/richdoc'

import { createLongPlanDoc } from '../harness/longplan.js'
import { formatSummary, SPIKE_BUDGETS, summarize } from '../harness/measure.js'
import { richDocToTiptap, tiptapToRichDoc } from './convert.js'
import { mountSpikeTiptap, type SpikeTiptapHandle } from './editor.js'

let handles: SpikeTiptapHandle[] = []

afterEach(() => {
  for (const handle of handles) handle.destroy()
  handles = []
})

function mount(doc = createRichDocSpikeDoc(createSequentialId('blk_tb'))) {
  const handle = mountSpikeTiptap(richDocToTiptap(doc))
  handles.push(handle)
  return { handle, doc }
}

describe('tiptap spike browser', () => {
  it('round-trips the spike doc through the mounted editor', () => {
    const { handle, doc } = mount()
    const back = tiptapToRichDoc(handle.editor.getJSON())
    expect(validateRichDoc(JSON.parse(JSON.stringify(back))).success).toBe(true)
    expect(back.blocks.map((block) => block.id)).toEqual(
      doc.blocks.map((block) => block.id)
    )
    expect(back.blocks.map((block) => block.type)).toEqual(
      doc.blocks.map((block) => block.type)
    )
  })

  it('types within budget', async () => {
    const { handle } = mount()
    handle.editor.commands.focus('end')
    const user = userEvent.setup()
    const samples: number[] = []
    const typed = 'zzqj09 typing probe text 123'
    for (const char of typed) {
      const start = performance.now()
      await user.keyboard(char)
      samples.push(performance.now() - start)
    }
    const summary = summarize(samples)
    console.log(`[tiptap] typing ${formatSummary(summary)}`)
    expect(handle.editor.getText()).toContain(typed)
    expect(summary.p95).toBeLessThan(SPIKE_BUDGETS.typingP95MsPerChar)
  })

  it('mounts the 1000-block plan within budget', () => {
    const doc = createLongPlanDoc(1000)
    const native = richDocToTiptap(doc)
    const start = performance.now()
    const handle = mountSpikeTiptap(native)
    handles.push(handle)
    const elapsed = performance.now() - start
    console.log(`[tiptap] long-load ${elapsed.toFixed(2)}ms`)
    expect(handle.editor.state.doc.childCount).toBe(1000)
    expect(elapsed).toBeLessThan(SPIKE_BUDGETS.longLoadMs)
  })

  it('serializes the 1000-block plan within budget', () => {
    const doc = createLongPlanDoc(1000)
    const handle = mountSpikeTiptap(richDocToTiptap(doc))
    handles.push(handle)
    const start = performance.now()
    const back = tiptapToRichDoc(handle.editor.getJSON())
    const elapsed = performance.now() - start
    console.log(`[tiptap] long-round-trip ${elapsed.toFixed(2)}ms`)
    expect(back.blocks).toHaveLength(1000)
    expect(validateRichDoc(JSON.parse(JSON.stringify(back))).success).toBe(true)
    expect(elapsed).toBeLessThan(SPIKE_BUDGETS.longRoundTripMs)
  })

  it('reorders and inserts blocks with stable ids', () => {
    const { handle, doc } = mount()
    const firstId = doc.blocks[0]?.id
    expect(firstId).toBeDefined()
    // Move the first block down one slot.
    handle.editor.commands.focus('start')
    expect(handle.editor.commands.moveSpikeBlockDown()).toBe(true)
    const moved = tiptapToRichDoc(handle.editor.getJSON())
    expect(moved.blocks[1]?.id).toBe(firstId)
    // Insert a paragraph at the top; existing ids stay put.
    handle.editor
      .chain()
      .focus('start')
      .insertContentAt(0, {
        type: 'paragraph',
        attrs: { richdocId: 'blk_inserted' },
        content: [{ type: 'text', text: 'Inserted' }],
      })
      .run()
    const after = tiptapToRichDoc(handle.editor.getJSON())
    expect(after.blocks[0]?.id).toBe('blk_inserted')
    expect(after.blocks.map((block) => block.id)).toContain(firstId)
    expect(validateRichDoc(JSON.parse(JSON.stringify(after))).success).toBe(
      true
    )
  })

  it('respects read-only mode', async () => {
    const doc = createRichDocSpikeDoc(createSequentialId('blk_tr'))
    const handle = mountSpikeTiptap(richDocToTiptap(doc), { readOnly: true })
    handles.push(handle)
    expect(handle.editor.isEditable).toBe(false)
    const before = handle.editor.getText()
    handle.element
      .querySelector('.ProseMirror')
      ?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await userEvent.setup().keyboard('should not appear')
    expect(handle.editor.getText()).toBe(before)
    const back = tiptapToRichDoc(handle.editor.getJSON())
    expect(back.blocks.map((block) => block.id)).toEqual(
      doc.blocks.map((block) => block.id)
    )
  })

  it('supports native undo and redo', () => {
    const { handle } = mount()
    const before = handle.editor.getText()
    handle.editor.chain().focus('end').insertContent('undo probe').run()
    expect(handle.editor.getText()).toContain('undo probe')
    expect(handle.editor.commands.undo()).toBe(true)
    expect(handle.editor.getText()).toBe(before)
    expect(handle.editor.commands.redo()).toBe(true)
    expect(handle.editor.getText()).toContain('undo probe')
  })

  it('parses pasted html tables into table nodes', () => {
    const { handle } = mount()
    const tablesBefore = tiptapToRichDoc(handle.editor.getJSON()).blocks.filter(
      (block) => block.type === 'table'
    ).length
    handle.editor
      .chain()
      .focus('end')
      .insertContent(
        '<table><tr><th>H1</th><th>H2</th></tr><tr><td>a</td><td>b</td></tr></table>'
      )
      .run()
    const back = tiptapToRichDoc(handle.editor.getJSON())
    expect(back.blocks.filter((block) => block.type === 'table').length).toBe(
      tablesBefore + 1
    )
    expect(validateRichDoc(JSON.parse(JSON.stringify(back))).success).toBe(true)
  })

  it('keeps pasted markdown as text without a paste rule', () => {
    const { handle } = mount()
    const blocksBefore = handle.editor.state.doc.childCount
    handle.editor.chain().focus('end').insertContent('# Not a heading').run()
    const back = tiptapToRichDoc(handle.editor.getJSON())
    // No markdown paste rule in the spike: the text lands inline, no new
    // heading block appears. D1 can wire A2 importMarkdown into a paste rule.
    expect(handle.editor.state.doc.childCount).toBe(blocksBefore)
    expect(
      back.blocks.some(
        (block) =>
          block.type === 'heading' &&
          JSON.stringify(block.data).includes('Not a heading')
      )
    ).toBe(false)
    expect(validateRichDoc(JSON.parse(JSON.stringify(back))).success).toBe(true)
  })

  it('opens the slash menu in an empty paragraph', async () => {
    const doc = createRichDocSpikeDoc(createSequentialId('blk_ts'))
    const native = richDocToTiptap(doc)
    native.content?.push({
      type: 'paragraph',
      attrs: { richdocId: 'blk_empty' },
    })
    const handle = mountSpikeTiptap(native)
    handles.push(handle)
    handle.editor.commands.focus('end')
    const user = userEvent.setup()
    await user.keyboard('/')
    const menu = document.body.querySelector('.spike-slash-menu')
    expect(menu).not.toBeNull()
    const heading = menu?.querySelector('[data-spike-slash="heading"]')
    expect(heading).not.toBeNull()
    ;(heading as HTMLButtonElement).click()
    expect(document.body.querySelector('.spike-slash-menu')).toBeNull()
    expect(handle.editor.isActive('heading', { level: 2 })).toBe(true)
  })
})
