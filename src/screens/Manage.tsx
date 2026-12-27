import { useDeferredValue, useState } from 'react'
import { Download } from 'lucide-react'
import { t, tx } from '../i18n'
import { AppIcon } from '../components/AppIcon'
import { CategoryChips, type CategoryFilter } from '../components/CategoryChips'
import { Button, SearchField, Segmented, vars } from '../components/controls'
import { Count, QueueStrip, StatusGlyph, TaskRow } from '../components/progress'
import { UnknownDevices } from '../components/UnknownDevices'
import { appTask, driverTask } from '../core/buildTasks'
import { summarize } from '../core/taskQueue'
import { apps } from '../data/catalog'
import { loadDetails, useDevice } from '../state/device'
import { useSetup, useTasks } from '../state/SetupContext'
import { useUi } from '../state/UiContext'
import type { AppCategory, TaskSpec } from '../types'

type RowState = 'current' | 'update' | 'none' | 'unknown'

interface Row {
  id: string
  /** 앱에만 있다. */
  appId?: string
  category?: AppCategory
  name: string
  about: string
  version: string
  /** 새 버전이 있을 때만 값이 있다. */
  next?: string
  state: RowState
  label: string
  /** 설치할 수 있는 항목에만 있다. */
  spec?: TaskSpec
}

const order: Record<RowState, number> = { update: 0, none: 1, unknown: 1, current: 2 }

function useRows(): Record<'apps' | 'drivers', Row[]> {
  const { packages, drivers, driverUpdates } = useDevice()
  const labels = {
    unknown: packages.error ? t('확인 안 됨') : t('확인하는 중'),
    none: t('설치 안 됨'),
    update: t('업데이트 있음'),
    current: t('최신'),
  }
  const appRows = apps.map((app): Row => {
    const found = packages.data?.[app.id]
    const state = !packages.data ? 'unknown' : !found ? 'none' : found.available ? 'update' : 'current'
    return {
      id: `app-${app.id}`,
      appId: app.id,
      category: app.category,
      name: t(app.name),
      about: t(app.summary),
      version: found?.installed ?? '',
      next: found?.available ?? undefined,
      state,
      label: labels[state],
      // 설치 여부를 확인하는 중에는 고르지 않게 한다. 확인에 실패했으면 설치는 시도할 수 있다.
      spec: state === 'current' || (state === 'unknown' && !packages.error) ? undefined : appTask(app),
    }
  })
  return {
    apps: appRows.sort((a, b) => order[a.state] - order[b.state]),
    drivers: [
      ...(driverUpdates.data ?? []).map(
        (d): Row => ({
          id: `driver-${d.id}`,
          name: d.title,
          about: d.model,
          version: d.date,
          state: 'update',
          label: t('설치 가능'),
          spec: driverTask(d),
        }),
      ),
      ...(drivers.data ?? []).map(
        (d): Row => ({
          id: `installed-${d.id}`,
          name: d.name,
          about: d.provider,
          version: d.version,
          state: 'current',
          label: t('설치됨'),
        }),
      ),
    ],
  }
}

/** 목록을 다 읽지 못했거나 비어 있을 때 보여 줄 문구 */
function useNotice(tab: 'apps' | 'drivers') {
  const { packages, driverUpdates } = useDevice()
  if (tab === 'apps') {
    return packages.error && t('설치된 앱을 확인하지 못했습니다. 설치는 시도할 수 있습니다. ({error})', { error: packages.error })
  }
  if (driverUpdates.error) return t('Windows Update에서 드라이버를 찾지 못했습니다. ({error})', { error: driverUpdates.error })
  if (!driverUpdates.data) return t('Windows Update에서 새 드라이버를 찾고 있습니다. 1분 넘게 걸릴 수 있습니다.')
  return driverUpdates.data.length ? undefined : t('Windows Update에 새로 설치할 드라이버가 없습니다.')
}

export function Manage() {
  const { route, navigate } = useUi()
  const { queues, phase } = useSetup()
  const tab = route.param === 'apps' ? 'apps' : 'drivers'
  const tasks = useTasks(queues.manage)
  const rows = useRows()
  const notice = useNotice(tab)
  const [selected, setSelected] = useState<string[]>([])
  const [category, setCategory] = useState<CategoryFilter>('all')
  const [query, setQuery] = useState('')
  const term = useDeferredValue(query.trim().toLowerCase())
  const { done, total, failed, finished } = summarize(tasks)
  const busy = total > 0 && !finished

  const doneIds = new Set(tasks.filter((t) => t.status === 'done').map((t) => t.id))
  const picked = [...rows.drivers, ...rows.apps].flatMap((r) =>
    r.spec && selected.includes(r.id) && !doneIds.has(r.id) ? [r.spec] : [],
  )

  const start = () => {
    queues.manage.load(picked)
    void queues.manage.run().then(loadDetails)
  }

  const visible = rows[tab].filter(
    (r) =>
      (tab === 'drivers' || category === 'all' || r.category === category) &&
      (!term || `${r.name} ${r.about}`.toLowerCase().includes(term)),
  )
  const updates = visible.filter((r) => r.state === 'update' && !doneIds.has(r.id) && !selected.includes(r.id))

  return (
    <div className="page manage">
      <header className="page-head">
        <h1>{t('드라이버 및 앱')}</h1>
        <p>{t('재설치하지 않고 이 PC에 필요한 항목만 설치하거나 업데이트합니다.')}</p>
      </header>

      <div className="toolbar">
        <Segmented
          label={t('종류')}
          value={tab}
          options={[
            { value: 'drivers', label: t('드라이버') },
            { value: 'apps', label: t('앱') },
          ]}
          onChange={(v) => navigate('manage', v)}
        />
        <SearchField label={t('이름으로 검색')} value={query} onChange={setQuery} />
        <p className="toolbar-count" aria-live="polite">
          {picked.length > 0 && (
            <>
              {tx('{n}개 선택', { n: <strong><Count value={picked.length} /></strong> })}
            </>
          )}
        </p>
        <Button
          variant="primary"
          data-tour="install"
          disabled={busy || phase !== 'configure' || picked.length === 0}
          onClick={start}
        >
          <Download aria-hidden="true" className="icon-drop" />
          {busy ? t('설치하는 중…') : t('선택 항목 설치')}
        </Button>
      </div>

      {total > 0 && (
        <section className="manage-job reveal" aria-label={t('설치 진행 상태')}>
          <div className="list-head">
            <h2 role="status">
              {busy ? t('{total}개 중 {done}개 설치함', { total, done }) : failed ? t('{failed}개 설치 실패', { failed }) : t('{done}개 설치 완료', { done })}
            </h2>
            {finished && (
              <Button size="sm" variant="quiet" onClick={() => queues.manage.load([])}>
                {t('목록 닫기')}
              </Button>
            )}
          </div>
          <QueueStrip tasks={tasks} label={t('선택 항목 설치 진행률')} />
          <ul className="task-list">
            {tasks.map((t, i) => (
              <TaskRow
                key={t.id}
                task={t}
                index={i}
                onRetry={(id) => void queues.manage.retry([id]).then(loadDetails)}
              />
            ))}
          </ul>
          {finished && tasks.some((t) => t.needsReboot) && (
            <p className="hint">{t('설치를 마무리하려면 PC를 다시 시작해 주세요.')}</p>
          )}
        </section>
      )}

      {notice && (
        <p className="hint manage-notice" role="status">
          {notice}
        </p>
      )}
      <div className="manage-list-top">
        {tab === 'apps' && <CategoryChips value={category} onChange={setCategory} />}
        {updates.length > 0 && (
          <Button
            size="sm"
            variant="quiet"
            disabled={busy}
            onClick={() => setSelected((s) => [...s, ...updates.map((r) => r.id)])}
          >
            {t('업데이트 {n}개 모두 선택', { n: updates.length })}
          </Button>
        )}
      </div>
      {visible.length > 0 ? (
        <div className="panel manage-table" key={`${tab}-${category}`}>
          <div className="manage-row manage-columns" aria-hidden="true">
            <span />
            <span>{t('이름')}</span>
            <span className="manage-version">{t('버전')}</span>
            <span>{t('상태')}</span>
          </div>
          <ul className="manage-list">
            {visible.map((r, i) => {
              const installed = doneIds.has(r.id)
              const current = r.state === 'current' || installed
              return (
                <li key={r.id} style={vars({ '--i': Math.min(i, 8) })}>
                  <label
                    className="manage-row"
                    data-tour={i === 0 ? 'pick' : undefined}
                    data-current={current || undefined}
                  >
                    {current ? (
                      <StatusGlyph status="done" />
                    ) : (
                      <input
                        type="checkbox"
                        className="check"
                        name="manage"
                        value={r.id}
                        checked={selected.includes(r.id)}
                        disabled={busy || !r.spec}
                        onChange={() =>
                          setSelected((s) => (s.includes(r.id) ? s.filter((x) => x !== r.id) : [...s, r.id]))
                        }
                      />
                    )}
                    <span className="manage-name">
                      {r.appId && <AppIcon id={r.appId} />}
                      <span className="app-text">
                        <span className="app-name" translate="no">{r.name}</span>
                        <span className="hint">{r.about}</span>
                      </span>
                    </span>
                    <span className="manage-version num">
                      {r.next && !installed ? (
                        <>
                          <span className="old">{r.version}</span> → {r.next}
                        </>
                      ) : (
                        (r.next ?? r.version)
                      )}
                    </span>
                    <span className="manage-state" data-state={current ? 'current' : r.state}>
                      {installed ? t('설치함') : r.label}
                    </span>
                  </label>
                </li>
              )
            })}
          </ul>
        </div>
      ) : (
        term && (
          <div className="empty">
            <p>{t('‘{query}’에 맞는 항목이 없습니다.', { query: query.trim() })}</p>
            <Button
              size="sm"
              onClick={() => {
                setQuery('')
                setCategory('all')
              }}
            >
              {t('전체 보기')}
            </Button>
          </div>
        )
      )}

      {tab === 'drivers' && <UnknownDevices />}
    </div>
  )
}
