export interface Box {
  x: number
  y: number
  width: number
  height: number
}

export type Side = 'right' | 'bottom' | 'top' | 'left' | 'none'

/** 비춘 곳과 설명 사이, 설명과 창 가장자리 사이의 간격 */
const GAP = 18
const EDGE = 12

const clamp = (value: number, max: number) => Math.max(EDGE, Math.min(value, max - EDGE))

/**
 * 비춘 곳을 가리지 않는 자리에 설명을 놓는다.
 * arrow는 설명 상자의 모서리에서 화살표까지의 거리다.
 */
export function placeCard(target: Box | null, card: { width: number; height: number }, view: { width: number; height: number }) {
  const maxX = view.width - card.width
  const maxY = view.height - card.height
  if (!target) return { side: 'none' as Side, x: Math.max(0, maxX / 2), y: Math.max(0, maxY / 2), arrow: 0 }

  const right = target.x + target.width
  const bottom = target.y + target.height
  const centerX = target.x + target.width / 2
  const centerY = target.y + target.height / 2
  const needX = card.width + GAP + EDGE
  const needY = card.height + GAP + EDGE

  const side: Side =
    view.width - right >= needX
      ? 'right'
      : view.height - bottom >= needY
        ? 'bottom'
        : target.y >= needY
          ? 'top'
          : target.x >= needX
            ? 'left'
            : 'none'

  const beside = side === 'right' || side === 'left'
  // 어느 쪽에도 자리가 없으면 창 아래쪽에 겹쳐 놓는다.
  const x = clamp(side === 'right' ? right + GAP : side === 'left' ? target.x - GAP - card.width : centerX - card.width / 2, maxX)
  const y = clamp(
    side === 'bottom' ? bottom + GAP : side === 'top' ? target.y - GAP - card.height : beside ? centerY - card.height / 2 : maxY,
    maxY,
  )
  const length = beside ? card.height : card.width
  const arrow = Math.max(20, Math.min(beside ? centerY - y : centerX - x, length - 20))
  return { side, x, y, arrow }
}
