import { useState } from 'react'
import { Power, RotateCw } from 'lucide-react'
import { Button, Segmented } from '../components/controls'
import { Count, QueueStrip, TaskRow } from '../components/progress'
import { UnknownDevices } from '../components/UnknownDevices'
import { windowsName } from '../core/buildTasks'
import { summarize } from '../core/taskQueue'
import { unknownDevices } from '../data/mock'
import { useSetup, useTasks } from '../state/SetupContext'
import { useUi } from '../state/UiContext'
import type { Task } from '../types'

type Filter = 'all' | 'app' | 'driver' | 'failed'

const matches = (task: Task, filter: Filter) =>
  filter === 'all' || (filter === 'failed' ? task.status === 'failed' : task.group === filter)

export function NewWindows() {
  const { config, queues, reset, log } = useSetup()
  const { navigate, notify } = useUi()
  const tasks = useTasks(queues.setup)
  const [filter, setFilter] = useState<Filter>('all')
  const [rebooted, setRebooted] = useState(false)
  const { total, done, failed, current, finished } = summarize(tasks)
  const count = (f: Filter) => tasks.filter((t) => matches(t, f)).length
  const needsReboot = !rebooted && tasks.some((t) => t.needsReboot && t.status === 'done')
  const shown = tasks.filter((t) => matches(t, filter))

  const title = !finished
    ? '앱과 드라이버를 설치하고 있습니다'
    : failed
      ? `${failed}개 항목을 설치하지 못했습니다`
      : '선택한 항목을 모두 설치했습니다'
  const lead = !finished
    ? `${windowsName(config)} 설치가 끝나 MosinTools가 남은 작업을 이어서 합니다.`
    : failed
      ? '나머지는 설치했습니다. 실패한 항목은 이유를 확인한 뒤 다시 시도해 주세요.'
      : `확인되지 않은 장치 ${unknownDevices.length}개는 아래에서 따로 확인해 주세요.`

  const retryFailed = () =>
    void queues.setup.retry(tasks.filter((t) => t.status === 'failed').map((t) => t.id))

  return (
    <div className="page stage">
      <header className="stage-head">
        <div className="page-head">
          <h1 className="swap-in" key={title}>
            {title}
          </h1>
          <p>{lead}</p>
        </div>
        <p className="stage-figure" aria-hidden="true">
          <Count value={done} />
          <span>/{total}</span>
        </p>
      </header>
      {total > 0 && <QueueStrip tasks={tasks} label="앱과 드라이버 설치 진행률" />}
      <p className="now" role="status">
        {current ? (
          <span className="swap-in" key={current.id}>
            지금 설치 중: <strong>{current.title}</strong>
          </span>
        ) : (
          <span className="swap-in">
            완료 {done}개, 실패 {failed}개, 확인되지 않은 장치 {unknownDevices.length}개
          </span>
        )}
      </p>

      {needsReboot && (
        <div className="notice reveal">
          <Power aria-hidden="true" />
          <div>
            <strong>그래픽 드라이버를 적용하려면 재부팅이 필요합니다</strong>
            <span className="hint">
              {finished ? '열어 둔 파일을 저장한 뒤 재부팅해 주세요.' : '남은 설치가 끝나면 재부팅할 수 있습니다.'}
            </span>
          </div>
          <Button
            size="sm"
            disabled={!finished}
            onClick={() => {
              setRebooted(true)
              log('info', '드라이버 적용을 위해 재부팅했습니다. (시뮬레이션)')
              notify('재부팅을 마친 것으로 처리했습니다. 실제로 재부팅하지는 않았습니다.')
            }}
          >
            지금 재부팅
          </Button>
        </div>
      )}

      <section className="block">
        <div className="list-head">
          <h2>설치 항목</h2>
          <Segmented
            label="항목 보기"
            value={filter}
            options={[
              { value: 'all', label: `전체 ${total}` },
              { value: 'driver', label: `드라이버 ${count('driver')}` },
              { value: 'app', label: `앱 ${count('app')}` },
              { value: 'failed', label: `실패 ${failed}` },
            ]}
            onChange={setFilter}
          />
        </div>
        {shown.length ? (
          <ul className="task-list" key={filter}>
            {shown.map((task, i) => (
              <TaskRow key={task.id} task={task} index={i} onRetry={(id) => void queues.setup.retry([id])} />
            ))}
          </ul>
        ) : (
          <div className="empty" key={filter}>
            <p>
              {filter === 'failed'
                ? '실패한 항목이 없습니다.'
                : filter === 'driver' && config.driverMode === 'windows-update'
                  ? '드라이버는 Windows Update가 설치합니다. Windows 설정에서 상태를 확인해 주세요.'
                  : '설치하도록 선택한 항목이 없습니다.'}
            </p>
          </div>
        )}
      </section>

      <UnknownDevices />

      <div className="stage-actions">
        <Button variant="quiet" onClick={() => navigate('settings', 'logs')}>
          로그 보기
        </Button>
        {failed > 0 && (
          <Button onClick={retryFailed}>
            <RotateCw aria-hidden="true" className="icon-spin-hover" />
            실패 항목 모두 다시 시도
          </Button>
        )}
        <Button
          variant="primary"
          disabled={!finished}
          onClick={() => {
            reset()
            navigate('home')
            notify('새 Windows 설정을 마쳤습니다.')
          }}
        >
          마치기
        </Button>
      </div>
    </div>
  )
}
