/** Text remains in this browser tab and is never placed in URLs or storage. */
export type SelectionDraft = {
  id: string
  source: string
  organizationId: string
  viewerId: string
  rows: Array<{ id: string; text: string }>
}

const pending = new Map<string, SelectionDraft>()

export function saveSelectionDraft(draft: SelectionDraft) {
  if (pending.size >= 5) {
    const oldest = pending.keys().next().value
    if (oldest) pending.delete(oldest)
  }
  pending.set(draft.id, draft)
}

export function getSelectionDraft(
  id: string,
  source: string,
  organizationId: string,
  viewerId: string
) {
  const draft = pending.get(id)
  return draft?.source === source &&
    draft.organizationId === organizationId &&
    draft.viewerId === viewerId
    ? draft
    : null
}

export function removeSelectionDraft(id: string) {
  pending.delete(id)
}

export function readIssueSelection(
  root: HTMLElement,
  selection: Selection | null
) {
  if (!selection || selection.isCollapsed || selection.rangeCount !== 1)
    return null
  const range = selection.getRangeAt(0)
  if (
    !root.contains(range.startContainer) ||
    !root.contains(range.endContainer)
  )
    return null
  const text = selection.toString().trim()
  if (!text) return null

  const checklist = Array.from(root.querySelectorAll('li'))
    .filter(
      (item) =>
        item.querySelector('input[type=checkbox]')?.closest('li') === item
    )
    .flatMap((item) => {
      if (!range.intersectsNode(item)) return []
      const itemRange = range.cloneRange()
      const bounds = document.createRange()
      bounds.selectNodeContents(item)
      if (itemRange.compareBoundaryPoints(Range.START_TO_START, bounds) < 0)
        itemRange.setStart(bounds.startContainer, bounds.startOffset)
      if (itemRange.compareBoundaryPoints(Range.END_TO_END, bounds) > 0)
        itemRange.setEnd(bounds.endContainer, bounds.endOffset)
      const copy = itemRange.cloneContents()
      // A nested checklist item is a separate draft, not duplicate text.
      for (const list of copy.querySelectorAll('ul, ol')) list.remove()
      const selectedText = copy.textContent?.trim()
      return selectedText ? [selectedText] : []
    })
  return { text, checklist }
}
