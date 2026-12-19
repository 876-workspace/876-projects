import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { SwipeRow, SwipeRowGroup, type SwipeAction } from './swipe-row'

const actions: SwipeAction[] = [
  {
    label: 'Record payment',
    href: '/invoices/inv_1/payments/new',
    tone: 'primary',
  },
  { label: 'More', onSelect: () => undefined },
]

function content(name: string) {
  return document
    .querySelector(`[data-testid="${name}"]`)!
    .closest('[data-slot="swipe-row-content"]') as HTMLElement
}

function swipe(
  target: HTMLElement,
  path: Array<[number, number]>,
  pointerId = 1
) {
  const [start, ...moves] = path
  fireEvent.pointerDown(target, {
    pointerId,
    pointerType: 'touch',
    clientX: start![0],
    clientY: start![1],
  })
  for (const [x, y] of moves)
    fireEvent.pointerMove(target, {
      pointerId,
      pointerType: 'touch',
      clientX: x,
      clientY: y,
    })
}

function release(target: HTMLElement, x: number, y: number, pointerId = 1) {
  fireEvent.pointerUp(target, {
    pointerId,
    pointerType: 'touch',
    clientX: x,
    clientY: y,
  })
}

function row(name: string) {
  return (
    <SwipeRow actions={actions}>
      <a data-testid={name} href={`/${name}`}>
        {name}
      </a>
    </SwipeRow>
  )
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('SwipeRow', () => {
  it('does not move until the finger travels more than 12px sideways', () => {
    render(row('a'))
    const target = content('a')
    swipe(target, [
      [200, 10],
      [190, 10],
    ])
    expect(target.style.transform).toBe('')
    fireEvent.pointerMove(target, {
      pointerId: 1,
      pointerType: 'touch',
      clientX: 180,
      clientY: 10,
    })
    expect(target.style.transform).toBe('translateX(-20px)')
  })

  it('leaves the row alone while the movement is mostly vertical', () => {
    render(row('a'))
    const target = content('a')
    // 20px sideways but 15px down: 20 is not more than 1.5 × 15.
    swipe(target, [
      [200, 10],
      [180, 25],
    ])
    expect(target.style.transform).toBe('')
  })

  it('snaps open past 40% of the actions and closes short of it', () => {
    render(row('a'))
    const target = content('a')
    const root = target.closest('[data-slot="swipe-row"]')!
    // Two actions are 160px wide; 40% is 64px.
    swipe(target, [
      [200, 10],
      [150, 10],
    ])
    release(target, 150, 10)
    expect(root.getAttribute('data-state')).toBe('closed')
    swipe(target, [
      [200, 10],
      [130, 10],
    ])
    release(target, 130, 10)
    expect(root.getAttribute('data-state')).toBe('open')
    expect(target.style.transform).toBe('translateX(-160px)')
    expect(screen.getByRole('link', { name: 'Record payment' })).toBeTruthy()
  })

  it('swallows the click that ends a swipe so the record does not open', () => {
    render(row('a'))
    const target = content('a')
    const onClick = vi.fn((event: MouseEvent) => event.preventDefault())
    screen.getByTestId('a').addEventListener('click', onClick)
    swipe(target, [
      [200, 10],
      [120, 10],
    ])
    release(target, 120, 10)
    fireEvent.click(screen.getByTestId('a'))
    expect(onClick).not.toHaveBeenCalled()
  })

  it('keeps one row open at a time and closes on a tap elsewhere', () => {
    render(
      <SwipeRowGroup>
        {row('a')}
        {row('b')}
        <button type="button">Outside</button>
      </SwipeRowGroup>
    )
    const a = content('a')
    const b = content('b')
    const state = (target: HTMLElement) =>
      target.closest('[data-slot="swipe-row"]')!.getAttribute('data-state')
    swipe(a, [
      [200, 10],
      [100, 10],
    ])
    release(a, 100, 10)
    expect(state(a)).toBe('open')
    swipe(
      b,
      [
        [200, 10],
        [100, 10],
      ],
      2
    )
    release(b, 100, 10, 2)
    expect(state(b)).toBe('open')
    expect(state(a)).toBe('closed')
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Outside' }))
    expect(state(b)).toBe('closed')
  })

  it('animates the snap unless the person prefers reduced motion', () => {
    const { unmount } = render(row('a'))
    expect(content('a').className).toContain('transition-transform')
    unmount()
    vi.stubGlobal(
      'matchMedia',
      vi.fn((query: string) => ({
        matches: query.includes('reduce'),
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      }))
    )
    render(row('b'))
    expect(content('b').className).not.toContain('transition-transform')
  })
})
