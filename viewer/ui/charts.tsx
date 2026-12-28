import { useState } from 'react'
import type { ReactNode } from 'react'
import { vars } from '../../src/components/controls'
import { formatDay, formatLongDay, formatNumber } from './labels'

/** 눈금이 1, 2, 5의 배수로 떨어지게 맞춘 최댓값 */
export function niceMax(value: number): number {
  if (value <= 4) return 4
  const unit = 10 ** Math.floor(Math.log10(value))
  return [1, 2, 4, 5, 10].map((n) => n * unit).find((n) => n >= value)!
}

interface ColumnsProps {
  title: string
  unit: string
  tone?: 'accent' | 'danger'
  days: { day: number; value: number }[]
}

/** 날짜별 막대. 막대가 아니라 그 날의 칸 전체가 반응한다. */
export function Columns({ title, unit, tone = 'accent', days }: ColumnsProps) {
  const [at, setAt] = useState<number | null>(null)
  const max = niceMax(Math.max(...days.map((d) => d.value)))
  const every = Math.ceil(days.length / 7)
  const last = days.length - 1
  return (
    <figure className="chart" data-tone={tone}>
      <figcaption>{title}</figcaption>
      <div className="chart-plot" style={vars({ '--count': days.length })}>
        <div className="chart-grid" aria-hidden="true">
          {[max, max / 2, 0].map((tick) => (
            <span key={tick}>{formatNumber(tick)}</span>
          ))}
        </div>
        <ol className="chart-columns" onPointerLeave={() => setAt(null)}>
          {days.map(({ day, value }, i) => (
            <li
              key={day}
              tabIndex={0}
              aria-label={`${formatLongDay(day)} ${formatNumber(value)}${unit}`}
              onPointerEnter={() => setAt(i)}
              onFocus={() => setAt(i)}
              onBlur={() => setAt(null)}
            >
              <span className="chart-bar" style={vars({ '--value': value / max, '--i': i })} data-empty={value === 0 || undefined} />
              {(last - i) % every === 0 && (
                <span className="chart-day" aria-hidden="true">
                  {formatDay(day)}
                </span>
              )}
            </li>
          ))}
        </ol>
        {at !== null && (
          <div className="chart-tip" style={vars({ '--at': (at + 0.5) / days.length })} data-side={at > last / 2 ? 'left' : 'right'}>
            <strong>
              {formatNumber(days[at].value)}
              {unit}
            </strong>
            <span>{formatLongDay(days[at].day)}</span>
          </div>
        )}
      </div>
    </figure>
  )
}

/** 이름과 값이 모두 적힌 가로 막대 */
export function Bars({ title, unit, items, empty }: { title: string; unit: string; items: { name: string; count: number }[]; empty: string }) {
  const [all, setAll] = useState(false)
  const max = Math.max(1, ...items.map((i) => i.count))
  const shown = all ? items : items.slice(0, 6)
  return (
    <Card title={title}>
      {items.length ? (
        <ul className="bars">
          {shown.map(({ name, count }, i) => (
            <li key={name}>
              <span className="bars-name" title={name}>
                {name}
              </span>
              <span className="bars-track" aria-hidden="true">
                <span style={vars({ '--value': count / max, '--i': i })} />
              </span>
              <span className="bars-value num">
                {formatNumber(count)}
                {unit}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="hint">{empty}</p>
      )}
      {items.length > 6 && (
        <button type="button" className="about-link" onClick={() => setAll(!all)}>
          {all ? '줄여 보기' : `${items.length - 6}개 더 보기`}
        </button>
      )}
    </Card>
  )
}

export function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="card">
      <h2>{title}</h2>
      {children}
    </section>
  )
}
