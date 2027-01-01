import { useEffect, useState } from 'react'
import { Minimize2 } from 'lucide-react'
import { t } from '../i18n'
import { appIcon } from '../components/AppIcon'
import { Button } from '../components/controls'
import { Mark } from '../components/Mark'
import { MosaicCanvas } from '../components/MosaicCanvas'
import { NetworkPanel } from '../components/NetworkPanel'
import { Count, QueueStrip } from '../components/progress'
import { summarize } from '../core/taskQueue'
import { api, errorText } from '../services/api'
import { coverScreen, uncoverScreen } from '../services/window'
import { useSetup, useTasks } from '../state/SetupContext'
import type { Task } from '../types'

/** 마지막 조각이 쌓이고 완료 문구를 읽을 시간(ms) */
const HOLD = 3200
/** 한 번에 보여 줄 앱 아이콘 수 */
const DOCK = 13

const titles: Record<Task['group'], string> = {
  prepare: '새 Windows를 정리하고 있습니다',
  finish: '새 Windows를 정리하고 있습니다',
  driver: '드라이버를 맞추고 있습니다',
  app: '앱을 설치하고 있습니다',
}

/** 지금 설치하는 앱이 늘 보이게 그 둘레만 잘라 낸다. */
function dockOf(apps: Task[]) {
  const now = apps.findIndex((t) => t.status === 'running' || t.status === 'waiting')
  const center = now < 0 ? apps.length : now
  const start = Math.max(0, Math.min(center - Math.floor(DOCK / 2), apps.length - DOCK))
  return { shown: apps.slice(start, start + DOCK), before: start, after: Math.max(0, apps.length - start - DOCK) }
}

/** 새 Windows를 설정하는 동안 화면 전체를 덮는 애니메이션 */
export function SetupCover() {
  const { queues, setCovered, log, offline: waiting } = useSetup()
  const tasks = useTasks(queues.setup)
  const { progress, current, finished, failed, total } = summarize(tasks)
  const [leaving, setLeaving] = useState(false)
  const over = total > 0 && finished

  useEffect(() => {
    // 인터넷을 연결하는 동안에는 Windows 설정과 허용 창이 화면 뒤에 숨지 않게 맨 위 고정을 푼다.
    void coverScreen(!waiting).catch((error: unknown) => log('warn', t('전체 화면으로 바꾸지 못했습니다. {reason}', { reason: errorText(error) })))
  }, [log, waiting])

  useEffect(() => () => void uncoverScreen().catch(() => {}), [])

  useEffect(() => {
    if (!over) return
    let stopped = false
    const hold = new Promise((resolve) => setTimeout(resolve, HOLD))
    // 앱 설치 프로그램이 탐색기를 닫았더라도 바탕 화면이 있는 상태로 걷는다.
    const desktop = api.ensureDesktop().catch((error: unknown) => log('error', errorText(error)))
    void Promise.all([hold, desktop]).then(() => {
      if (!stopped) setLeaving(true)
    })
    return () => {
      stopped = true
    }
  }, [over, log])

  const apps = tasks.filter((t) => t.group === 'app')
  const { shown, before, after } = dockOf(apps)
  const title = over
    ? failed
      ? t('확인할 항목이 남았습니다')
      : t('새 Windows가 준비됐습니다')
    : waiting
      ? t('인터넷을 기다리고 있습니다')
      : t(titles[current?.group ?? 'finish'])
  const detail = over
    ? failed
      ? t('{failed}개 항목을 설치하지 못했습니다. 이유를 보여 드리겠습니다.', { failed })
      : t('이제 바탕 화면으로 넘어갑니다.')
    : t(current?.title ?? '')

  return (
    <div className="cover" data-leaving={leaving || undefined}>
      <MosaicCanvas progress={over ? 1 : progress} leaving={leaving} onLeft={() => setCovered(false)} />
      <header className="cover-top">
        <span className="cover-brand" translate="no">
          <Mark size={24} />
          MosinTools
        </span>
        {!over && (
          <Button size="sm" variant="quiet" onClick={() => setCovered(false)}>
            <Minimize2 aria-hidden="true" />
            {t('창으로 보기')}
          </Button>
        )}
      </header>

      <div className="cover-body" data-network={waiting || undefined}>
        <div>
          <p className="cover-figure" aria-hidden="true">
            <Count value={over ? 100 : Math.floor(progress * 100)} />
            <span>%</span>
          </p>
          <h1 className="swap-in" key={title}>
            {title}
          </h1>
          <p className="cover-detail" role="status">
            <span className="swap-in" key={detail}>
              {detail}
            </span>
          </p>
        </div>
        {waiting && <NetworkPanel />}
      </div>

      <footer className="cover-foot">
        {apps.length > 0 && (
          <ul className="cover-dock" aria-label={t('설치할 앱')}>
            {before > 0 && <li className="cover-more num">+{before}</li>}
            {shown.map((task) => (
              <li key={task.id} data-status={task.status}>
                <img src={appIcon(task.target)} alt={t(task.title)} width={44} height={44} draggable={false} />
              </li>
            ))}
            {after > 0 && <li className="cover-more num">+{after}</li>}
          </ul>
        )}
        <QueueStrip tasks={tasks} label={t('새 Windows 설정 진행률')} />
        <p className="hint">
          {t('끝날 때까지 PC를 끄지 마세요. 한 항목이 오래 멈춰 있으면 창으로 보기를 눌러 설치 창이 떠 있는지 확인해 주세요.')}
        </p>
      </footer>
    </div>
  )
}
