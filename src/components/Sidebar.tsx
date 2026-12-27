import type { MouseEvent, ReactNode } from 'react'
import { BadgeCheck, House, MonitorDown, Package, Settings as SettingsIcon } from 'lucide-react'
import { t } from '../i18n'
import { summarize } from '../core/taskQueue'
import { useSetup, useTasks } from '../state/SetupContext'
import { hrefFor, useUi } from '../state/UiContext'
import type { Screen } from '../state/UiContext'
import { About } from './About'
import { vars } from './controls'
import { QueueStrip } from './progress'

const items: { screen: Screen; label: string; icon: ReactNode }[] = [
  { screen: 'home', label: '홈', icon: <House aria-hidden="true" /> },
  { screen: 'reinstall', label: 'Windows 재설치', icon: <MonitorDown aria-hidden="true" /> },
  { screen: 'manage', label: '드라이버 및 앱', icon: <Package aria-hidden="true" /> },
  { screen: 'activation', label: '정품 인증', icon: <BadgeCheck aria-hidden="true" /> },
  { screen: 'settings', label: '설정', icon: <SettingsIcon aria-hidden="true" /> },
]

/** 새 탭 열기 같은 브라우저 기본 동작은 남기고, 일반 클릭만 앱 안에서 처리한다. */
export function NavLink({
  screen,
  param,
  children,
  ...rest
}: {
  screen: Screen
  param?: string
  children: ReactNode
  className?: string
  title?: string
  'aria-current'?: 'page'
}) {
  const { navigate } = useUi()
  const onClick = (e: MouseEvent) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return
    e.preventDefault()
    navigate(screen, param)
  }
  return (
    <a href={hrefFor(screen, param)} onClick={onClick} {...rest}>
      {children}
    </a>
  )
}

function RunningJob() {
  const { phase, queues } = useSetup()
  const { route } = useUi()
  const tasks = useTasks(phase === 'setup' ? queues.setup : queues.prepare)
  if (phase === 'configure' || tasks.length === 0 || route.screen === 'reinstall') return null
  const { progress, failed, finished } = summarize(tasks)
  const text = failed
    ? t('{failed}개 항목 확인 필요', { failed })
    : finished
      ? t('완료')
      : t('{percent}% 진행됨', { percent: Math.round(progress * 100) })
  return (
    <NavLink screen="reinstall" className="job">
      <span className="job-title">{phase === 'setup' ? t('앱과 드라이버 설치') : t('재설치 준비')}</span>
      <QueueStrip tasks={tasks} label={t('재설치 진행 상태')} />
      <span className="hint num">{text}</span>
    </NavLink>
  )
}

export function Sidebar() {
  const { route } = useUi()
  const index = items.findIndex((i) => i.screen === route.screen)
  return (
    <nav className="sidebar" aria-label={t('주 메뉴')} style={vars({ '--index': index })}>
      <div className="nav-list" data-tour="menu">
        <span className="nav-thumb" aria-hidden="true" />
        {items.map(({ screen, label, icon }) => (
          <NavLink
            key={screen}
            screen={screen}
            className="nav-item"
            title={t(label)}
            aria-current={screen === route.screen ? 'page' : undefined}
          >
            {icon}
            <span>{t(label)}</span>
          </NavLink>
        ))}
      </div>
      <div className="sidebar-foot">
        <RunningJob />
        <div className="about" data-tour="about">
          <About />
        </div>
      </div>
    </nav>
  )
}
