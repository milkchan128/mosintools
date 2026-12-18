import { useId } from 'react'

/* 미리보기에만 쓰는 Windows 배경과 아이콘. Microsoft의 이미지 파일을 쓰지 않고 직접 그렸다. */

/** 같은 구조의 두 곡선 사이를 채워 겹겹이 접힌 천처럼 보이게 한다. */
function folds(outer: string, inner: string, count: number): string[] {
  const from = outer.match(/-?\d+/g)!.map(Number)
  const to = inner.match(/-?\d+/g)!.map(Number)
  return Array.from({ length: count }, (_, layer) => {
    const t = layer / (count - 1)
    let i = 0
    return outer.replace(/-?\d+/g, () => {
      const value = from[i] + (to[i] - from[i]) * t
      i += 1
      return value.toFixed(1)
    })
  })
}

const petals = [
  {
    tone: 'deep',
    paths: folds(
      'M400 420 C470 380 520 265 595 265 C660 268 690 310 687 355 C680 430 620 440 590 520 L400 520 Z',
      'M430 470 C490 420 540 372 590 366 C622 368 622 392 606 420 C590 450 575 480 566 520 L440 520 Z',
      7,
    ),
  },
  {
    tone: 'main',
    paths: folds(
      'M296 170 C340 100 400 60 462 60 C545 62 592 125 582 205 C570 300 470 300 408 352 C384 376 392 404 424 414 L450 520 L300 520 Z',
      'M228 240 C290 200 370 178 418 184 C452 190 450 222 436 250 C416 286 372 306 364 340 C356 372 376 398 404 414 L440 520 L300 520 Z',
      8,
    ),
  },
  {
    tone: 'light',
    paths: folds(
      'M160 226 C176 196 250 222 320 222 C372 228 364 290 370 344 C374 420 390 470 420 520 L250 520 C200 420 168 300 160 226 Z',
      'M134 296 C146 262 220 262 286 256 C340 254 352 296 356 356 C360 420 376 470 400 520 L250 520 C200 440 152 360 134 296 Z',
      4,
    ),
  },
  {
    tone: 'light',
    paths: folds(
      'M116 390 C120 350 196 310 250 308 C306 308 318 352 336 404 C350 446 366 486 390 520 L214 520 C186 466 120 440 116 390 Z',
      'M244 404 C246 378 276 376 296 396 C318 412 326 440 336 464 C344 486 352 500 360 520 L262 520 C254 480 246 440 244 404 Z',
      4,
    ),
  },
] as const

export function Wallpaper({ dark, win10 }: { dark: boolean; win10: boolean }) {
  const id = useId()
  const url = (name: string) => `url(#${id}${name})`

  if (win10) {
    return (
      <svg className="win-wallpaper" viewBox="0 0 800 500" preserveAspectRatio="xMidYMid slice">
        <defs>
          <radialGradient id={`${id}sky`} cx="0.68" cy="0.5" r="0.75">
            <stop offset="0" stopColor="#1f8fe0" />
            <stop offset="0.45" stopColor="#0b4f93" />
            <stop offset="1" stopColor="#031a36" />
          </radialGradient>
          <linearGradient id={`${id}beam`} x1="1" x2="0">
            <stop offset="0" stopColor="#bfe9ff" stopOpacity="0.6" />
            <stop offset="1" stopColor="#3aa5ea" stopOpacity="0" />
          </linearGradient>
        </defs>
        <rect width="800" height="500" fill={url('sky')} />
        <path d="M500 180 L0 20 L0 250 L500 245 Z M500 255 L0 260 L0 480 L500 325 Z" fill={url('beam')} />
        <path
          d="M500 178 L572 168 L572 246 L500 246 Z M580 167 L668 154 L668 246 L580 246 Z M500 254 L572 254 L572 332 L500 322 Z M580 254 L668 254 L668 346 L580 333 Z"
          fill="#d9f3ff"
        />
      </svg>
    )
  }

  const tones = dark
    ? { light: ['#3f86ff', '#0a2fd0'], main: ['#2f74ff', '#04146b'], deep: ['#1c5ae6', '#020a2c'] }
    : { light: ['#3aa2ff', '#0556e0'], main: ['#2a8cff', '#0436b4'], deep: ['#1c7cf2', '#03226e'] }

  return (
    <svg className="win-wallpaper" viewBox="0 0 800 500" preserveAspectRatio="xMidYMid slice">
      <defs>
        <radialGradient id={`${id}sky`} cx="0.5" cy="0.55" r="0.75">
          <stop offset="0" stopColor={dark ? '#0d2c56' : '#cddceb'} />
          <stop offset="1" stopColor={dark ? '#020a18' : '#80abc8'} />
        </radialGradient>
        {Object.entries(tones).map(([name, [top, bottom]]) => (
          <linearGradient key={name} id={`${id}${name}`} x1="0.2" y1="0" x2="0.75" y2="1">
            <stop offset="0" stopColor={top} />
            <stop offset="1" stopColor={bottom} />
          </linearGradient>
        ))}
        {/* 앞쪽 겹이 뒤쪽 겹에 드리우는 그림자 */}
        <filter id={`${id}shade`} x="-20%" y="-20%" width="140%" height="140%">
          <feDropShadow dx="5" dy="-3" stdDeviation="7" floodColor={dark ? '#000a3a' : '#01247e'} floodOpacity="0.75" />
        </filter>
      </defs>
      <rect width="800" height="500" fill={url('sky')} />
      {petals.map(({ tone, paths }, group) =>
        paths.map((d, i) => (
          <path
            key={`${group}-${i}`}
            d={d}
            fill={url(tone)}
            stroke={dark ? '#6aa5ff' : '#7cc4ff'}
            strokeOpacity={tone === 'deep' ? 0.3 : 0.6}
            strokeWidth="1.2"
            filter={i > 0 ? url('shade') : undefined}
          />
        )),
      )}
    </svg>
  )
}

export const WindowsLogo = () => (
  <svg viewBox="0 0 16 16">
    <path
      d="M1 1h6.6v6.6H1zM8.4 1H15v6.6H8.4zM1 8.4h6.6V15H1zM8.4 8.4H15V15H8.4z"
      fill="var(--win-logo)"
    />
  </svg>
)

export const FolderIcon = () => (
  <svg viewBox="0 0 16 16">
    <path d="M1 3.6C1 2.7 1.7 2 2.6 2h3l1.6 1.6h6.2c.9 0 1.6.7 1.6 1.6V8H1z" fill="#d99a1c" />
    <path d="M1 6.2C1 5.5 1.5 5 2.2 5h11.6c.7 0 1.2.5 1.2 1.2v6.2c0 .9-.7 1.6-1.6 1.6H2.6c-.9 0-1.6-.7-1.6-1.6z" fill="#ffd05c" />
  </svg>
)

export const ExplorerIcon = () => (
  <svg viewBox="0 0 16 16">
    <path d="M1 3.6C1 2.7 1.7 2 2.6 2h3l1.6 1.6h6.2c.9 0 1.6.7 1.6 1.6V8H1z" fill="#e0a021" />
    <path d="M1 6.2C1 5.5 1.5 5 2.2 5h11.6c.7 0 1.2.5 1.2 1.2v6.2c0 .9-.7 1.6-1.6 1.6H2.6c-.9 0-1.6-.7-1.6-1.6z" fill="#ffd45f" />
    <path d="M4 14v-2.4c0-.9.7-1.6 1.6-1.6h4.8c.9 0 1.6.7 1.6 1.6V14h-2v-1.6H6V14z" fill="#2f86d6" />
  </svg>
)

export const WordIcon = () => (
  <svg viewBox="0 0 16 16">
    <path d="M4 1h6l4 4v8.6c0 .8-.6 1.4-1.4 1.4H4.4c-.8 0-1.4-.6-1.4-1.4V2z" fill="#fff" stroke="#b9c3cf" strokeWidth="0.6" />
    <path d="M10 1v3c0 .6.4 1 1 1h3z" fill="#d5dde6" />
    <rect x="1" y="6" width="8" height="7" rx="1" fill="#1f5dbe" />
    <path d="m2.8 7.8.9 3.4L5 8.2l1.3 3 .9-3.4" fill="none" stroke="#fff" strokeWidth="0.9" strokeLinejoin="round" />
  </svg>
)

export const PhotoIcon = () => (
  <svg viewBox="0 0 16 16">
    <rect x="1" y="2.5" width="14" height="11" rx="1" fill="#fff" />
    <rect x="1.8" y="3.3" width="12.4" height="9.4" fill="#8fd0f4" />
    <circle cx="11.2" cy="5.8" r="1.2" fill="#ffe08a" />
    <path d="m1.8 10.4 3.4-3.2 3 3 1.8-1.4 4.2 3v.9H1.8z" fill="#3f8f5f" />
  </svg>
)

export const BinIcon = () => (
  <svg viewBox="0 0 16 16">
    <path d="M2.6 3h10.8l-1.2 11.2c0 .5-.5.8-1 .8H4.8c-.5 0-1-.3-1-.8z" fill="#dfe9f1" stroke="#9fb3c2" strokeWidth="0.6" />
    <ellipse cx="8" cy="3" rx="5.4" ry="1.3" fill="#f7fafc" stroke="#9fb3c2" strokeWidth="0.6" />
    <path d="M6 10.4 8 7l2 3.4z" fill="none" stroke="#2f86d6" strokeWidth="1.1" strokeLinejoin="round" />
  </svg>
)

export const EdgeIcon = () => {
  const id = useId()
  return (
    <svg viewBox="0 0 16 16">
      <defs>
        <linearGradient id={id} x1="0" y1="0.2" x2="1" y2="0.6">
          <stop offset="0" stopColor="#1b9de2" />
          <stop offset="1" stopColor="#5fd66b" />
        </linearGradient>
      </defs>
      <circle cx="8" cy="8" r="7" fill="#1260b8" />
      <path d="M1 8a7 7 0 0 1 14-.6c0 2-1.4 3.2-3.3 3.2-1.5 0-2.1-.6-1.6-1.4.5-.9.2-3.4-2.5-3.4C4.6 5.8 1.8 7 1 8z" fill={`url(#${id})`} />
      <path d="M6.3 9.5c0 2.7 2.2 4.3 4.7 4.2A7 7 0 0 1 8 15c-2.8-.3-4.2-2.2-4.2-4.5 0-1.6.8-2.9 2.3-3.7-.2.7.2 1.7.2 2.7z" fill="#2fb5ee" />
    </svg>
  )
}

export const StoreIcon = () => (
  <svg viewBox="0 0 16 16">
    <path d="M5.2 4V3c0-.8.6-1.4 1.4-1.4h2.8c.8 0 1.4.6 1.4 1.4v1" fill="none" stroke="#2f9be6" strokeWidth="1.1" />
    <path d="M1.4 4h13.2v8.8c0 1-.8 1.8-1.8 1.8H3.2c-1 0-1.8-.8-1.8-1.8z" fill="#1f6fc4" />
    <path d="M5 6.3h2.7V9H5z" fill="#f25f3a" />
    <path d="M8.3 6.3H11V9H8.3z" fill="#86c440" />
    <path d="M5 9.6h2.7v2.7H5z" fill="#35b3ee" />
    <path d="M8.3 9.6H11v2.7H8.3z" fill="#ffc52e" />
  </svg>
)

export const TaskViewIcon = () => (
  <svg viewBox="0 0 16 16">
    <rect x="4.5" y="4.5" width="10" height="9" rx="1.2" fill="var(--win-ink-3)" opacity="0.6" />
    <rect x="1.5" y="2" width="10" height="9" rx="1.2" fill="var(--win-task)" stroke="var(--win-ink)" strokeWidth="0.9" />
  </svg>
)

export const PcIcon = () => (
  <svg viewBox="0 0 16 16">
    <rect x="1" y="2.5" width="14" height="9" rx="1" fill="#5b6b7b" />
    <rect x="1.9" y="3.4" width="12.2" height="7.2" fill="#3aa5ea" />
    <path d="M6.5 11.5h3v1.5h2v1h-7v-1h2z" fill="#8494a3" />
  </svg>
)

export const DriveIcon = ({ system }: { system?: boolean }) => (
  <svg viewBox="0 0 16 16">
    <path d="M2.8 5h10.4L15 9.5H1z" fill="#c8d0d8" />
    <rect x="1" y="9.3" width="14" height="4" rx="0.8" fill="#8794a1" />
    <circle cx="12.8" cy="11.3" r="0.7" fill="#6fe07c" />
    {system && <path d="M2 1.5h2.3v2.3H2zM4.7 1.5H7v2.3H4.7zM2 4.2h2.3v2.3H2zM4.7 4.2H7v2.3H4.7z" fill="#2f9be6" />}
  </svg>
)

const tiles = {
  desktop: ['#2f9be6', 'M4 5h8v5H4zM7 10h2v1.5H7z'],
  downloads: ['#1fa27a', 'M7.3 4h1.4v4h2L8 11 5.3 8h2zM5 11.6h6v1H5z'],
  documents: ['#5f7f9f', 'M5 4h6v1H5zM5 6.5h6v1H5zM5 9h4v1H5z'],
  pictures: ['#2b7fd0', 'm3.5 11 3-4 2 2.4L10 8l2.5 3z'],
} as const

/** 탐색기 왼쪽과 빠른 액세스에 나오는 바탕 화면, 다운로드 같은 폴더 */
export const PlaceIcon = ({ place }: { place: keyof typeof tiles }) => (
  <svg viewBox="0 0 16 16">
    <rect x="1" y="2" width="14" height="12" rx="1.6" fill={tiles[place][0]} />
    <path d={tiles[place][1]} fill="#fff" />
  </svg>
)
