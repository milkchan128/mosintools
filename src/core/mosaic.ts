/**
 * 로고의 보라색 조각으로 화면을 아래부터 채우는 모자이크.
 * 조각은 가로 6, 세로 간격 4 비율이라 위아래와 양옆이 빈틈없이 맞물린다.
 * WinPE 화면(crates/pe/src/scene.rs)도 같은 그림을 쓴다.
 */
export interface Mosaic {
  columns: number
  rows: number
  /** 조각 하나의 너비(px) */
  size: number
  /** 채우는 순서대로 적은 칸 번호 (줄 * columns + 칸) */
  order: number[]
}

/** 조각 너비에 대한 한 줄 높이 */
export const PITCH = 4 / 6

/** 위치마다 늘 같은 0~1 사이 값. 다시 그려도 모양이 흔들리지 않는다. */
export const noise = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453
  return x - Math.floor(x)
}

export function layMosaic(width: number, height: number): Mosaic {
  const size = Math.max(48, Math.min(96, width / 24))
  const columns = Math.ceil(width / size)
  // 조각의 뾰족한 위아래가 화면 밖까지 나가야 가장자리에 빈틈이 없다.
  const rows = Math.ceil(height / (size * PITCH)) + 2
  const depth = (cell: number) => Math.floor(cell / columns) - noise(cell) * 2.6
  const order = Array.from({ length: columns * rows }, (_, i) => i).sort((a, b) => depth(b) - depth(a))
  return { columns, rows, size, order }
}

/** 진행률만큼 채워야 하는 조각 수 */
export const filledCount = (mosaic: Mosaic, progress: number) =>
  Math.floor(mosaic.order.length * Math.max(0, Math.min(1, progress)))
