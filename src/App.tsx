import { useEffect, useRef, useState } from 'react'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { t } from './i18n'
import { ConsentDialog } from './components/Consent'
import { Dialog } from './components/controls'
import { Sidebar } from './components/Sidebar'
import { TitleBar } from './components/TitleBar'
import { Toaster } from './components/Toaster'
import { Tutorial } from './components/Tutorial'
import { summarize } from './core/taskQueue'
import { Activation } from './screens/Activation'
import { Home } from './screens/Home'
import { Manage } from './screens/Manage'
import { NewWindows } from './screens/NewWindows'
import { Prepare } from './screens/Prepare'
import { Settings } from './screens/Settings'
import { SetupCover } from './screens/SetupCover'
import { Wizard } from './screens/wizard/Wizard'
import { track, trackStart } from './services/telemetry'
import { getDevice } from './state/device'
import { useSetup } from './state/SetupContext'
import { useUi } from './state/UiContext'

function Reinstall() {
  const { phase, cleaning } = useSetup()
  if (phase === 'prepare' || cleaning) return <Prepare />
  if (phase === 'setup') return <NewWindows />
  return <Wizard />
}

const screens = { home: Home, reinstall: Reinstall, manage: Manage, activation: Activation, settings: Settings }

/** 준비만 하고 앱을 닫았을 때 남은 파일을 정리할지 묻는다. */
function LeftoverDialog() {
  const [open, setOpen] = useState(true)
  const { cleanUp } = useSetup()
  const { notify } = useUi()
  return (
    <Dialog
      open={open}
      title={t('이전에 준비한 재설치 파일이 남아 있습니다')}
      confirmLabel={t('정리하기')}
      cancelLabel={t('나중에')}
      onClose={() => setOpen(false)}
      onConfirm={() => {
        setOpen(false)
        void cleanUp().then((error) => notify(error ?? t('남은 파일을 지우고 C:를 원래 크기로 되돌렸습니다.')))
      }}
    >
      <p>{t('임시 공간과 부팅 항목을 지우고 C:를 원래 크기로 되돌립니다. 자료는 바뀌지 않습니다.')}</p>
      <p className="hint">{t('나중에 재설치를 다시 시작하면 자동으로 정리합니다.')}</p>
    </Dialog>
  )
}

export function App({ leftover }: { leftover: boolean }) {
  const { route, notify, tutorial } = useUi()
  const { phase, queues, covered } = useSetup()
  const main = useRef<HTMLElement>(null)
  const mounted = useRef(false)
  const Current = screens[route.screen]
  const screenKey = route.screen === 'reinstall' ? `reinstall-${phase}` : route.screen

  // 화면이 바뀌면 본문으로 초점을 옮겨 키보드와 화면 낭독기 사용자가 이어서 읽게 한다.
  useEffect(() => {
    if (mounted.current) {
      main.current?.scrollTo({ top: 0 })
      main.current?.focus({ preventScroll: true })
    }
    mounted.current = true
  }, [screenKey])

  useEffect(() => trackStart(getDevice().pc), [])
  useEffect(() => track({ kind: 'screen', name: screenKey }), [screenKey])

  // 디스크를 바꾸는 도중에 닫히지 않게 한다.
  useEffect(() => {
    const stop = getCurrentWindow().onCloseRequested((event) => {
      if (!summarize(queues.prepare.getSnapshot()).current) return
      event.preventDefault()
      notify(t('재설치를 준비하는 중에는 닫을 수 없습니다. 먼저 재설치를 취소해 주세요.'))
    })
    return () => void stop.then((off) => off())
  }, [notify, queues])

  return (
    <div className="app">
      <a
        className="skip-link"
        href="#main"
        onClick={(e) => {
          e.preventDefault()
          main.current?.focus()
        }}
      >
        {t('본문으로 건너뛰기')}
      </a>
      <TitleBar />
      <div className="app-body" inert={covered}>
        <Sidebar />
        <main id="main" ref={main} tabIndex={-1} className="main">
          <div className="screen" key={screenKey}>
            <Current />
          </div>
        </main>
      </div>
      {covered && <SetupCover />}
      {leftover && <LeftoverDialog />}
      {tutorial && <Tutorial />}
      {phase === 'configure' && !covered && !leftover && !tutorial && <ConsentDialog />}
      <Toaster />
    </div>
  )
}
