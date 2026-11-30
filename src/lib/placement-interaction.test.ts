import { describe, expect, it } from 'vitest'
import { clampPlacement } from './pdf-placement'
import {
  KEYBOARD_MOVE_STEP,
  POINTER_DRAG_THRESHOLD,
  KEYBOARD_RESIZE_STEP,
  movePlacementByKeyboard,
  resizePlacementByKeyboard,
  snapPlacement,
} from './placement-interaction'

const pageAspect = 0.75
const imageAspect = 2
const initial = { x: 0.2, y: 0.2, width: 0.2 }

describe('placement interaction geometry', () => {
  it('uses a small intentional pointer movement threshold', () => {
    expect(POINTER_DRAG_THRESHOLD).toBe(4)
  })
  it('snaps a placement edge to the page centre and reports the guide', () => {
    const result = snapPlacement({ ...initial, x: 0.298 }, pageAspect, imageAspect, [], 0.008, true)
    expect(result.placement.x).toBeCloseTo(0.3)
    expect(result.guides.x).toBe(0.5)
  })

  it('snaps to another placement alignment', () => {
    const result = snapPlacement({ ...initial, x: 0.302 }, pageAspect, imageAspect, [{ x: 0.5, y: 0.2, width: 0.2 }], 0.008, true)
    expect(result.placement.x).toBeCloseTo(0.3)
    expect(result.guides.x).toBe(0.5)
  })

  it('shows guides without changing coordinates until snapping is requested', () => {
    const result = snapPlacement({ ...initial, x: 0.298 }, pageAspect, imageAspect)
    expect(result.placement.x).toBe(0.298)
    expect(result.guides.x).toBe(0.5)
  })

  it('does not snap when outside the threshold', () => {
    const result = snapPlacement({ ...initial, x: 0.25 }, pageAspect, imageAspect)
    expect(result.placement.x).toBe(0.25)
    expect(result.guides.x).toBeUndefined()
  })

  it('moves with fine and coarse keyboard increments while staying in bounds', () => {
    const fine = movePlacementByKeyboard(initial, 'ArrowRight', pageAspect, imageAspect)
    const coarse = movePlacementByKeyboard(initial, 'ArrowDown', pageAspect, imageAspect, true)
    expect(fine.x).toBeCloseTo(initial.x + KEYBOARD_MOVE_STEP)
    expect(coarse.y).toBeCloseTo(initial.y + 0.01)
    expect(clampPlacement({ ...fine, x: 2 }, pageAspect, imageAspect).x).toBeLessThanOrEqual(0.8)
  })

  it('resizes with keyboard controls and preserves aspect ratio through width geometry', () => {
    const resized = resizePlacementByKeyboard(initial, 1, pageAspect, imageAspect)
    expect(resized.width).toBeCloseTo(initial.width + KEYBOARD_RESIZE_STEP)
    expect(resized.width).toBeGreaterThan(initial.width)
  })
})
