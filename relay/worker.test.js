import { describe, expect, it } from 'vitest'
import { clean } from './worker.js'

const id = 'a'.repeat(32)
const batch = (events, rest = {}) => ({ id, install: id, version: '0.6.0', events, ...rest })

describe('중계 서버', () => {
  it('아는 값만 남긴다', () => {
    const event = { at: 1, kind: 'log', message: '가', level: null, ip: '1.2.3.4' }
    expect(clean(batch([event], { name: '이름' }))).toEqual(batch([{ at: 1, kind: 'log', message: '가' }]))
  })

  it('형식이 다르면 거절한다', () => {
    const event = { at: 1, kind: 'log' }
    for (const bad of [
      null,
      batch([]),
      batch(Array(201).fill(event)),
      batch([event], { id: 'x' }),
      batch([event], { install: undefined }),
      batch([{ ...event, kind: 'other' }]),
      batch([{ ...event, at: 'x' }]),
      batch([{ ...event, message: 'a'.repeat(4001) }]),
    ]) {
      expect(clean(bad)).toBeNull()
    }
  })
})
