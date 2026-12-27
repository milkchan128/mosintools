import { useDeferredValue, useState } from 'react'
import { t, tx } from '../../i18n'
import { AppIcon } from '../../components/AppIcon'
import { CategoryChips, type CategoryFilter } from '../../components/CategoryChips'
import { Button, SearchField, vars } from '../../components/controls'
import { Count } from '../../components/progress'
import { apps, categories } from '../../data/catalog'
import { useSetup } from '../../state/SetupContext'

export function StepApps() {
  const { config, updateConfig } = useSetup()
  const [category, setCategory] = useState<CategoryFilter>('all')
  const [query, setQuery] = useState('')
  const term = useDeferredValue(query.trim().toLowerCase())

  const visible = apps.filter(
    (a) =>
      (category === 'all' || a.category === category) &&
      (!term || `${t(a.name)} ${t(a.summary)}`.toLowerCase().includes(term)),
  )
  const chosen = apps.filter((a) => config.appIds.includes(a.id))

  const toggle = (id: string) =>
    updateConfig({
      appIds: config.appIds.includes(id)
        ? config.appIds.filter((x) => x !== id)
        : [...config.appIds, id],
    })

  return (
    <>
      <div className="toolbar">
        <SearchField label={t('앱 이름 검색')} value={query} onChange={setQuery} />
        <p className="toolbar-count" aria-live="polite">
          {tx('{n}개 선택', { n: <strong><Count value={chosen.length} /></strong> })}
        </p>
        <Button
          variant="quiet"
          size="sm"
          disabled={chosen.length === 0}
          onClick={() => updateConfig({ appIds: [] })}
        >
          {t('선택 해제')}
        </Button>
      </div>

      <CategoryChips value={category} onChange={setCategory} />

      {visible.length ? (
        <ul className="app-grid" key={category}>
          {visible.map((app, i) => (
            <li key={app.id} style={vars({ '--i': Math.min(i, 8) })}>
              <label className="app-row">
                <AppIcon id={app.id} />
                <span className="app-text">
                  <span className="app-name" translate="no">{t(app.name)}</span>
                  <span className="hint">{t(app.summary)}</span>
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
          <p>{t('‘{query}’에 맞는 앱이 없습니다.', { query: query.trim() || t(categories.find((c) => c.id === category)?.name ?? '') })}</p>
          <Button
            size="sm"
            onClick={() => {
              setQuery('')
              setCategory('all')
            }}
          >
            {t('전체 앱 보기')}
          </Button>
        </div>
      )}
    </>
  )
}
