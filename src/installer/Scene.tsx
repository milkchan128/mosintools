import { vars } from '../components/controls'

/** 로고의 가운데 조각을 네 겹으로 나눈다. 한 단계가 끝날 때마다 한 겹씩 내려앉아 M이 완성된다. */
const layers = [3, 2, 1, 0]

/** 뒤에서 내려오는 작은 조각. 자리와 속도를 정해 두어 켤 때마다 같은 그림이 나온다. */
const flakes = [
  { x: 9, size: 13, time: 7.5, delay: -1.2 },
  { x: 23, size: 9, time: 9.5, delay: -6.1 },
  { x: 38, size: 16, time: 6.5, delay: -3.4 },
  { x: 57, size: 10, time: 8.8, delay: -7.7 },
  { x: 72, size: 14, time: 7.1, delay: -4.9 },
  { x: 88, size: 9, time: 10, delay: -2.3 },
]

export function Scene({ done, view }: { done: number; view: string }) {
  return (
    <div className="scene" data-view={view} aria-hidden="true">
      <div className="scene-flakes">
        {flakes.map(({ x, size, time, delay }) => (
          <svg key={x} viewBox="5 6 6 7" width={size} style={vars({ '--x': `${x}%`, '--time': `${time}s`, '--delay': `${delay}s` })}>
            <path d="M5 6l3 3 3-3v4l-3 3-3-3z" />
          </svg>
        ))}
      </div>
      <svg className="scene-mark" viewBox="0 -6 16 22">
        <path className="scene-wave" d="M5 6l3 3 3-3v4l-3 3-3-3z" />
        <path className="scene-post" d="M1 2l3 3v9H1z" />
        <path className="scene-post scene-post-right" d="M15 2l-3 3v9h3z" />
        <path className="scene-slot" d="M5 6l3 3 3-3v4l-3 3-3-3z" />
        <g className="scene-piece">
          {layers.map((layer, i) => (
            <path
              key={layer}
              className="scene-layer"
              data-state={i < done ? 'set' : i === done ? 'now' : 'next'}
              style={vars({ '--i': i })}
              // 겹 사이에 틈이 보이지 않게 아래 겹과 조금 겹친다.
              d={`M5 ${6 + layer}l3 3 3-3v${layer === 3 ? 1 : 1.15}l-3 3-3-3z`}
            />
          ))}
        </g>
      </svg>
    </div>
  )
}
