import { afterEach, describe, expect, it } from 'vitest'
import { page, userEvent } from 'vitest/browser'
import {
  createRichDocSpikeDoc,
  createSequentialId,
  validateRichDoc,
} from '@876/projects/richdoc'

import { createLongPlanDoc } from '../harness/longplan.js'
import { formatSummary, SPIKE_BUDGETS, summarize } from '../harness/measure.js'
import { editorJsToRichDoc, richDocToEditorJs } from './convert.js'
import { mountSpikeEditorJs, type SpikeEditorJsHandle } from './editor.js'

let handles: SpikeEditorJsHandle[] = []

afterEach(async () => {
  for (const handle of handles) await handle.destroy()
  handles = []
  document.querySelector('.spike-slash-menu')?.remove()
})

async function mount(
  doc = createRichDocSpikeDoc(createSequentialId('blk_eb'))
) {
  const handle = await mountSpikeEditorJs(richDocToEditorJs(doc))
  handles.push(handle)
  return { handle, doc }
}

describe('editorjs spike browser', () => {
  it('round-trips the spike doc through the mounted editor', async () => {
    const { handle, doc } = await mount()
    const saved = await handle.editor.save()
    const back = editorJsToRichDoc(saved)
    expect(validateRichDoc(JSON.parse(JSON.stringify(back))).success).toBe(true)
    expect(back.blocks.map((block) => block.id)).toEqual(
      doc.blocks.map((block) => block.id)
    )
    expect(back.blocks.map((block) => block.type)).toEqual(
      doc.blocks.map((block) => block.type)
    )
  })

  it('types within budget', async () => {
    const { handle } = await mount()
    handle.editor.blocks.insert(
      'paragraph',
      { text: '' },
      undefined,
      0,
      false,
      false,
      'blk_typing'
    )
    expect(handle.editor.caret.setToBlock(0, 'end')).toBe(true)
    const typingElement = handle.editor.blocks
      .getBlockByIndex(0)
      ?.holder.querySelector<HTMLElement>('[contenteditable="true"]')
    expect(typingElement).toBeTruthy()
    await page.elementLocator(typingElement!).click()
    const user = userEvent.setup()
    const samples: number[] = []
    const typed = 'zzqj09 typing probe text 123'
    for (const char of typed) {
      const start = performance.now()
      await user.keyboard(char)
      samples.push(performance.now() - start)
    }
    const summary = summarize(samples)
    console.log(`[editorjs] typing ${formatSummary(summary)}`)
    const saved = await handle.editor.save()
    const paragraph = saved.blocks.find((block) => block.id === 'blk_typing')
    expect(JSON.stringify(paragraph?.data ?? {})).toContain(typed)
    expect(summary.p95).toBeLessThan(SPIKE_BUDGETS.typingP95MsPerChar)
  })

  it('mounts the 1000-block plan within budget', async () => {
    const doc = createLongPlanDoc(1000)
    const native = richDocToEditorJs(doc)
    const start = performance.now()
    const handle = await mountSpikeEditorJs(native)
    handles.push(handle)
    const elapsed = performance.now() - start
    console.log(`[editorjs] long-load ${elapsed.toFixed(2)}ms`)
    expect(handle.editor.blocks.getBlocksCount()).toBe(1000)
    expect(elapsed).toBeLessThan(SPIKE_BUDGETS.longLoadMs)
  })

  it('serializes the 1000-block plan within budget', async () => {
    const doc = createLongPlanDoc(1000)
    const handle = await mountSpikeEditorJs(richDocToEditorJs(doc))
    handles.push(handle)
    const start = performance.now()
    const back = editorJsToRichDoc(await handle.editor.save())
    const elapsed = performance.now() - start
    console.log(`[editorjs] long-round-trip ${elapsed.toFixed(2)}ms`)
    expect(back.blocks).toHaveLength(1000)
    expect(validateRichDoc(JSON.parse(JSON.stringify(back))).success).toBe(true)
    expect(elapsed).toBeLessThan(SPIKE_BUDGETS.longRoundTripMs)
  })

  it('reorders and inserts blocks with stable ids', async () => {
    const { handle, doc } = await mount()
    const firstId = doc.blocks[0]?.id
    expect(firstId).toBeDefined()
    handle.editor.blocks.move(1, 0)
    const moved = editorJsToRichDoc(await handle.editor.save())
    expect(moved.blocks[1]?.id).toBe(firstId)
    handle.editor.blocks.insert(
      'paragraph',
      { text: 'Inserted' },
      undefined,
      0,
      false,
      false,
      'blk_inserted'
    )
    const after = editorJsToRichDoc(await handle.editor.save())
    expect(after.blocks[0]?.id).toBe('blk_inserted')
    expect(after.blocks.map((block) => block.id)).toContain(firstId)
    expect(
      (after.blocks[0]?.data as { content?: { text?: string }[] })?.content?.[0]
        ?.text
    ).toBe('Inserted')
    expect(validateRichDoc(JSON.parse(JSON.stringify(after))).success).toBe(
      true
    )
  })

  it('respects read-only mode', async () => {
    const doc = createRichDocSpikeDoc(createSequentialId('blk_er'))
    const handle = await mountSpikeEditorJs(richDocToEditorJs(doc), {
      readOnly: true,
    })
    handles.push(handle)
    expect(handle.editor.readOnly.isEnabled).toBe(true)
    const before = handle.holder.textContent
    await page.getByText('Kickoff notes', { exact: false }).first().click()
    await userEvent.setup().keyboard('should not appear')
    // Editor.js intentionally disables save() in read-only mode.
    expect(handle.holder.textContent).toBe(before)
    expect(handle.editor.blocks.getBlocksCount()).toBe(doc.blocks.length)
  })
})
