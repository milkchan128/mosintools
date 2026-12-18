import { useDeferredValue, useState } from 'react'
import { Search } from 'lucide-react'
import { Button, vars } from '../../components/controls'
import { Count } from '../../components/progress'
import { formatMb } from '../../core/format'
import { apps, categories } from '../../data/mock'
import { useSetup } from '../../state/SetupContext'
import type { AppCategory } from '../../types'

export function StepApps() {
  const { config, updateConfig } = useSetup()
  const [category, setCategory] = useState<AppCategory | 'all'>('all')
  const [query, setQuery] = useState('')
  const term = useDeferredValue(query.trim().toLowerCase())

  const visible = apps.filter(
    (a) =>
      (category === 'all' || a.category === category) &&
      (!term || `${a.name} ${a.summary}`.toLowerCase().includes(term)),
  )
  const chosen = apps.filter((a) => config.appIds.includes(a.id))
  const size = chosen.reduce((sum, a) => sum + a.sizeMb, 0)

  const toggle = (id: string) =>
    updateConfig({
      appIds: config.appIds.includes(id)
        ? config.appIds.filter((x) => x !== id)
        : [...config.appIds, id],
    })

  return (
    <>
      <div className="toolbar">
        <label className="search">
          <Search aria-hidden="true" />
          <input
            type="search"
            name="app-search"
            aria-label="앱 검색"
            placeholder="앱 이름 검색…"
            autoComplete="off"
            spellCheck={false}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <p className="toolbar-count" aria-live="polite">
          <strong>
            <Count value={chosen.length} suffix="개" />
          </strong>{' '}
          선택, <span className="num">{formatMb(size)}</span>
        </p>
        <Button
          variant="quiet"
          size="sm"
          disabled={chosen.length === 0}
          onClick={() => updateConfig({ appIds: [] })}
        >
          선택 해제
        </Button>
      </div>

      <div className="chips" role="group" aria-label="분류">
        {[{ id: 'all' as const, name: '전체' }, ...categories].map((c) => (
          <button
            key={c.id}
            type="button"
            className="chip"
            aria-pressed={category === c.id}
            onClick={() => setCategory(c.id)}
          >
            {c.name}
          </button>
        ))}
      </div>

      {visible.length ? (
        <ul className="app-grid" key={category}>
          {visible.map((app, i) => (
            <li key={app.id} style={vars({ '--i': Math.min(i, 8) })}>
              <label className="app-row">
                <span className="app-letter" aria-hidden="true">
                  {app.name[0]}
                </span>
                <span className="app-text">
                  <span className="app-name" translate="no">{app.name}</span>
                  <span className="hint">
                    {app.summary}, <span className="num">{formatMb(app.sizeMb)}</span>
                  </span>
                </span>
                <input
                  type="checkbox"
                  className="check"
                  name="apps"
                  value={app.id}
                  checked={config.appIds.includes(app.id)}
                  onChange={() => toggle(app.id)}
                />
              </label>
            </li>
          ))}
        </ul>
      ) : (
        <div className="empty">
          <p>‘{query.trim() || categories.find((c) => c.id === category)?.name}’에 맞는 앱이 없습니다.</p>
          <Button
            size="sm"
            onClick={() => {
              setQuery('')
              setCategory('all')
            }}
          >
            전체 앱 보기
          </Button>
        </div>
      )}
    </>
  )
}
