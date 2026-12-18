import { useEffect, useRef } from 'react'
import { filledCount, layMosaic, noise, PITCH } from '../core/mosaic'

interface Props {
  progress: number
  /** 다 채운 조각을 떨어뜨려 뒤 화면을 드러낸다. */
  leaving: boolean
  onLeft: () => void
}

/** 떨어지는 시간, 내려앉은 뒤 빛이 가시는 시간, 걷히는 시간(ms) */
const FALL = 900
const GLOW = 1400
const LEAVE = 1100
/** 이미 쌓여 있는 조각 */
const SETTLED = -1e6

const ease = (t: number) => 1 - (1 - t) ** 3

/** 작업이 끝날 때마다 조각이 떨어져 쌓이는 배경 */
export function MosaicCanvas({ progress, leaving, onLeft }: Props) {
  const ref = useRef<HTMLCanvasElement>(null)
  const latest = useRef({ progress, leaving, onLeft })

  useEffect(() => {
    latest.current = { progress, leaving, onLeft }
  }, [progress, leaving, onLeft])

  useEffect(() => {
    const canvas = ref.current!
    const context = canvas.getContext('2d')!
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let width = 0
    let height = 0
    let ratio = 1
    let mosaic = layMosaic(1, 1)
    let piece = new Path2D()
    /** 채우는 순서대로 적은, 조각이 떨어지기 시작하는 시각 */
    let dropped: number[] = []
    let leftAt = 0
    let frame = 0

    const resize = () => {
      width = window.innerWidth
      height = window.innerHeight
      ratio = window.devicePixelRatio
      canvas.width = Math.round(width * ratio)
      canvas.height = Math.round(height * ratio)
      mosaic = layMosaic(width, height)
      // 크기가 바뀌면 이미 쌓인 만큼은 다시 떨어뜨리지 않고 놓아 둔다.
      if (dropped.length) dropped = Array(filledCount(mosaic, latest.current.progress)).fill(SETTLED)
      const u = mosaic.size / 6
      piece = new Path2D(`M0 0L${3 * u} ${3 * u}L${6 * u} 0V${4 * u}L${3 * u} ${7 * u}L0 ${4 * u}Z`)
    }

    const draw = (now: number) => {
      const { progress, leaving, onLeft } = latest.current
      const { columns, rows, size, order } = mosaic
      const pitch = size * PITCH
      const target = filledCount(mosaic, progress)

      // 진행률이 한꺼번에 늘어나도 조각은 차례로 떨어지되, 늦어도 1.2초 안에는 모두 떨어지기 시작한다.
      let next = Math.max(now, dropped[dropped.length - 1] ?? 0)
      const gap = Math.max(0, Math.min(28, (now + 1200 - next) / Math.max(1, target - dropped.length)))
      while (dropped.length < target) dropped.push(still ? SETTLED : (next += gap))

      if (leaving && !leftAt) leftAt = now
      const gone = leftAt ? (now - leftAt) / LEAVE : 0

      context.setTransform(ratio, 0, 0, ratio, 0, 0)
      context.clearRect(0, 0, width, height)
      if (!leaving) {
        context.fillStyle = '#0c0c0d'
        context.fillRect(0, 0, width, height)
      }
      const put = (x: number, y: number, strength: number) => {
        const [r, g, b] = [12 + 110 * strength, 12 + 63 * strength, 13 + 211 * strength].map(Math.round)
        context.setTransform(ratio, 0, 0, ratio, x * ratio, y * ratio)
        context.fillStyle = `rgb(${r} ${g} ${b})`
        context.fill(piece)
      }

      // 오래 걸리는 작업 중에도 멈춘 것처럼 보이지 않게 흐린 조각이 뒤에서 계속 떨어진다.
      for (let i = 0; i < 18 && !still && !leaving; i++) {
        const turn = now / (5200 + noise(i) * 5200) + noise(i + 40)
        const t = turn % 1
        const column = Math.floor(noise(i + Math.floor(turn) * 7) * columns)
        put(column * size, t * (height + size * 2) - size * 1.5, (0.1 + noise(i + 80) * 0.16) * (1 - t * 0.7))
      }
      // 쌓인 조각 위를 대각선으로 지나가는 빛
      const sweep = ((now / 5200) % 1) * (columns + rows + 16) - 8

      for (let i = 0; i < dropped.length; i++) {
        const age = now - dropped[i]
        if (age < 0) continue
        const cell = order[i]
        const column = cell % columns
        const row = Math.floor(cell / columns)
        const fall = Math.min(1, age / FALL)
        // 맨 아래 줄은 뾰족한 끝이 화면 밖으로 나간다.
        const home = height - (rows - row) * pitch
        let y = home - (1 - ease(fall)) * (home + size * 2)
        if (gone) {
          const t = Math.max(0, gone * 1.5 - noise(cell) * 0.5)
          y += t * t * (height + size * 3)
        }
        if (y > height) continue
        const distance = Math.abs(column + rows - row - sweep)
        const shine = still || distance > 3 ? 0 : (1 - distance / 3) * 0.2
        const glow = fall < 1 ? 1 : Math.max(0, 1 - (age - FALL) / GLOW)
        // 글자가 잘 읽히도록 자리를 잡은 조각과 글자가 있는 왼쪽 조각은 어둡게 가라앉힌다.
        const light = Math.max(0.3, Math.min(1, ((column + 0.5) / columns - 0.3) * 2.5))
        put(column * size, y, Math.min(1, 0.13 + noise(cell + 9) * 0.12 + shine + glow * 0.7 * light))
      }

      if (leaving && (still || gone >= 1)) onLeft()
      else frame = requestAnimationFrame(draw)
    }

    resize()
    window.addEventListener('resize', resize)
    frame = requestAnimationFrame(draw)
    return () => {
      window.removeEventListener('resize', resize)
      cancelAnimationFrame(frame)
    }
  }, [])

  return <canvas ref={ref} className="cover-canvas" aria-hidden="true" />
}
