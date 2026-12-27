import { describe, expect, it } from 'vitest'
import { placeCard } from './tour'
import type { Box } from './tour'

const card = { width: 340, height: 180 }
const view = { width: 1200, height: 800 }

const overlaps = (a: Box, b: Box) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

describe('placeCard', () => {
  it.each([
    ['왼쪽 메뉴', { x: 8, y: 48, width: 204, height: 190 }, 'right'],
    ['넓은 막대', { x: 256, y: 60, width: 900, height: 60 }, 'bottom'],
    ['오른쪽 아래 단추', { x: 1090, y: 750, width: 90, height: 36 }, 'top'],
    ['세로로 긴 오른쪽 영역', { x: 700, y: 40, width: 480, height: 740 }, 'left'],
  ])('%s을 가리지 않는다', (_, target, side) => {
    const place = placeCard(target, card, view)
    expect(place.side).toBe(side)
    expect(overlaps({ ...card, x: place.x, y: place.y }, target)).toBe(false)
    expect(place.x).toBeGreaterThanOrEqual(12)
    expect(place.y).toBeGreaterThanOrEqual(12)
    expect(place.x + card.width).toBeLessThanOrEqual(view.width - 12)
    expect(place.y + card.height).toBeLessThanOrEqual(view.height - 12)
  })

  it('화살표가 비춘 곳의 가운데를 가리킨다', () => {
    const target = { x: 1090, y: 750, width: 90, height: 36 }
    const place = placeCard(target, card, view)
    expect(place.x + place.arrow).toBe(1135)
  })

  it('자리가 없으면 창 안쪽 아래에, 대상이 없으면 가운데에 놓는다', () => {
    expect(placeCard({ x: 0, y: 0, width: 1200, height: 800 }, card, view)).toMatchObject({ side: 'none', y: 608 })
    expect(placeCard(null, card, view)).toMatchObject({ side: 'none', x: 430, y: 310 })
  })
})
