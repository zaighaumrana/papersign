import { clampPlacement, getSignatureHeightRatio } from './pdf-placement'

export type PlacementGeometry = { x: number; y: number; width: number }
export type AlignmentGuides = { x?: number; y?: number }
export type SnapResult<T extends PlacementGeometry> = { placement: T; guides: AlignmentGuides }

export const POINTER_DRAG_THRESHOLD = 4
export const KEYBOARD_MOVE_STEP = 0.002
export const KEYBOARD_MOVE_LARGE_STEP = 0.01
export const KEYBOARD_RESIZE_STEP = 0.005
export const KEYBOARD_RESIZE_LARGE_STEP = 0.02

type AxisCandidate = { value: number; guide: number; distance: number }

function closestSnap(candidates: AxisCandidate[], threshold: number) {
  return candidates
    .filter((candidate) => candidate.distance <= threshold)
    .sort((a, b) => a.distance - b.distance)[0]
}

export function snapPlacement<T extends PlacementGeometry>(
  candidate: T,
  pageAspectRatio: number,
  imageAspectRatio: number,
  peers: PlacementGeometry[] = [],
  threshold = 0.008,
  applySnap = false,
  applySnap = false,
): SnapResult<T> {
  const height = getSignatureHeightRatio(candidate.width, pageAspectRatio, imageAspectRatio)
  const xTargets = [0, 0.5, 1, ...peers.flatMap((peer) => [peer.x, peer.x + peer.width / 2, peer.x + peer.width])]
  const yTargets = [0, 0.5, 1, ...peers.flatMap((peer) => {
    const peerHeight = getSignatureHeightRatio(peer.width, pageAspectRatio, imageAspectRatio)
    return [peer.y, peer.y + peerHeight / 2, peer.y + peerHeight]
  })]
  const xPoints = [candidate.x, candidate.x + candidate.width / 2, candidate.x + candidate.width]
  const yPoints = [candidate.y, candidate.y + height / 2, candidate.y + height]
  const xMatches = xPoints.flatMap((point) => xTargets.map((target) => ({ value: candidate.x + target - point, guide: target, distance: Math.abs(point - target) })))
  const yMatches = yPoints.flatMap((point) => yTargets.map((target) => ({ value: candidate.y + target - point, guide: target, distance: Math.abs(point - target) })))
  const xMatch = closestSnap(xMatches, threshold)
  const yMatch = closestSnap(yMatches, threshold)
  const adjusted = {
    ...candidate,
    ...(applySnap && xMatch ? { x: xMatch.value } : {}),
    ...(applySnap && yMatch ? { y: yMatch.value } : {}),
  }
  return {
    placement: clampPlacement(adjusted, pageAspectRatio, imageAspectRatio),
    guides: { ...(xMatch ? { x: xMatch.guide } : {}), ...(yMatch ? { y: yMatch.guide } : {}) },
  }
}

export function movePlacementByKeyboard<T extends PlacementGeometry>(
  placement: T,
  key: 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight',
  pageAspectRatio: number,
  imageAspectRatio: number,
  large = false,
): T {
  const step = large ? KEYBOARD_MOVE_LARGE_STEP : KEYBOARD_MOVE_STEP
  const delta = key === 'ArrowLeft' ? { x: -step, y: 0 }
    : key === 'ArrowRight' ? { x: step, y: 0 }
      : key === 'ArrowUp' ? { x: 0, y: -step } : { x: 0, y: step }
  return clampPlacement({ ...placement, x: placement.x + delta.x, y: placement.y + delta.y }, pageAspectRatio, imageAspectRatio)
}

export function resizePlacementByKeyboard<T extends PlacementGeometry>(
  placement: T,
  direction: -1 | 1,
  pageAspectRatio: number,
  imageAspectRatio: number,
  large = false,
): T {
  const step = large ? KEYBOARD_RESIZE_LARGE_STEP : KEYBOARD_RESIZE_STEP
  return clampPlacement({ ...placement, width: placement.width + direction * step }, pageAspectRatio, imageAspectRatio)
}
