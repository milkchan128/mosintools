import { useState } from 'react'
import { Download } from 'lucide-react'
import { Button, Segmented, vars } from '../components/controls'
import { Count, QueueStrip, StatusGlyph, TaskRow } from '../components/progress'
import { UnknownDevices } from '../components/UnknownDevices'
import { appTask, driverTask } from '../core/buildTasks'
import { summarize } from '../core/taskQueue'
import { apps, drivers } from '../data/mock'
import { useSetup, useTasks } from '../state/SetupContext'
import { useUi } from '../state/UiContext'
import type { TaskSpec } from '../types'

interface Row {
  id: string
  name: string
  about: string
  installed?: string
  version: string
  spec: TaskSpec
}

const rows: Record<'apps' | 'drivers', Row[]> = {
  apps: apps.map((a) => ({
    id: `app-${a.id}`,
    name: a.name,
    about: a.summary,
    installed: a.installed,
    version: a.version,
    spec: appTask(a),
  })),
  drivers: drivers.map((d) => ({
    id: `driver-${d.id}`,
    name: d.name,
    about: d.device,
    installed: d.installed,
    version: d.version,
    spec: driverTask(d),
  })),
}
const allRows = [...rows.drivers, ...rows.apps]
const order = (r: Row) => (!r.installed ? 1 : r.installed !== r.version ? 0 : 2)
rows.apps.sort((a, b) => order(a) - order(b))
rows.drivers.sort((a, b) => order(a) - order(b))

export function Manage() {
  const { route, navigate } = useUi()
  const { queues } = useSetup()
  const tab = route.param === 'apps' ? 'apps' : 'drivers'
  const tasks = useTasks(queues.manage)
  const [finishedIds, setFinishedIds] = useState<string[]>([])
  const [selected, setSelected] = useState(() =>
    allRows.filter((r) => order(r) === 0).map((r) => r.id),
  )
  const { done, total, failed, finished } = summarize(tasks)
  const busy = total > 0 && !finished

  // 이 화면을 떠났다 돌아와도 설치한 결과가 남도록 큐의 완료 항목을 함께 본다.
  const doneIds = new Set([...finishedIds, ...tasks.filter((t) => t.status === 'done').map((t) => t.id)])
  const isCurrent = (r: Row) => r.installed === r.version || doneIds.has(r.id)
  const picked = allRows.filter((r) => selected.includes(r.id) && !isCurrent(r))

  const start = () => {
    setFinishedIds([...doneIds])
    queues.manage.load(picked.map((r) => r.spec))
    void queues.manage.run()
  }

  return (
    <div className="page manage">
      <header className="page-head">
        <h1>드라이버 및 앱</h1>
        <p>재설치하지 않고 이 PC에 필요한 항목만 설치하거나 업데이트합니다.</p>
      </header>

      <div className="toolbar">
        <Segmented
          label="종류"
          value={tab}
          options={[
            { value: 'drivers', label: '드라이버' },
            { value: 'apps', label: '앱' },
          ]}
          onChange={(v) => navigate('manage', v)}
        />
        <p className="toolbar-count" aria-live="polite">
          <strong>
            <Count value={picked.length} suffix="개" />
          </strong>{' '}
          선택
        </p>
        <Button variant="primary" disabled={busy || picked.length === 0} onClick={start}>
          <Download aria-hidden="true" className="icon-drop" />
          {busy ? '설치하는 중…' : '선택 항목 설치'}
        </Button>
      </div>

      {total > 0 && (
        <section className="manage-job reveal" aria-label="설치 진행 상태">
          <div className="list-head">
            <h2 role="status">
              {busy ? `${total}개 중 ${done}개 설치함` : failed ? `${failed}개 설치 실패` : `${done}개 설치 완료`}
            </h2>
            {finished && (
              <Button
                size="sm"
                variant="quiet"
                onClick={() => {
                  setFinishedIds([...doneIds])
                  queues.manage.load([])
                }}
              >
                목록 닫기
              </Button>
            )}
          </div>
          <QueueStrip tasks={tasks} label="선택 항목 설치 진행률" />
          <ul className="task-list">
            {tasks.map((t, i) => (
              <TaskRow key={t.id} task={t} index={i} onRetry={(id) => void queues.manage.retry([id])} />
            ))}
          </ul>
        </section>
      )}

      <ul className="manage-list" key={tab}>
        {rows[tab].map((r, i) => {
          const current = isCurrent(r)
          return (
            <li key={r.id} style={vars({ '--i': Math.min(i, 8) })}>
              <label className="manage-row" data-current={current || undefined}>
                {current ? (
                  <StatusGlyph status="done" />
                ) : (
                  <input
                    type="checkbox"
                    className="check"
                    name="manage"
                    value={r.id}
                    checked={selected.includes(r.id)}
                    disabled={busy}
                    onChange={() =>
                      setSelected((s) => (s.includes(r.id) ? s.filter((x) => x !== r.id) : [...s, r.id]))
                    }
                  />
                )}
                <span className="app-text">
                  <span className="app-name" translate="no">{r.name}</span>
                  <span className="hint">{r.about}</span>
                </span>
                <span className="manage-version num">
                  {current ? (
                    r.version
                  ) : r.installed ? (
                    <>
                      <span className="old">{r.installed}</span> → {r.version}
                    </>
                  ) : (
                    r.version
                  )}
                </span>
                <span className="manage-state" data-state={current ? 'current' : r.installed ? 'update' : 'none'}>
                  {current ? '최신' : r.installed ? '업데이트 있음' : '설치 안 됨'}
                </span>
              </label>
            </li>
          )
        })}
      </ul>

      {tab === 'drivers' && <UnknownDevices />}
    </div>
  )
}
