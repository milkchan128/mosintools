import { useEffect, useRef } from 'react'
import { Sidebar } from './components/Sidebar'
import { TitleBar } from './components/TitleBar'
import { Toaster } from './components/Toaster'
import { Home } from './screens/Home'
import { Manage } from './screens/Manage'
import { NewWindows } from './screens/NewWindows'
import { Prepare } from './screens/Prepare'
import { Settings } from './screens/Settings'
import { WinPe } from './screens/WinPe'
import { Wizard } from './screens/wizard/Wizard'
import { useSetup } from './state/SetupContext'
import { useUi } from './state/UiContext'

function Reinstall() {
  const { phase } = useSetup()
  if (phase === 'prepare') return <Prepare />
  if (phase === 'setup') return <NewWindows />
  return <Wizard />
}

const screens = { home: Home, reinstall: Reinstall, manage: Manage, settings: Settings }

export function App() {
  const { route } = useUi()
  const { phase } = useSetup()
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

  return (
    <div className="app" data-phase={phase}>
      {phase !== 'winpe' && (
        <a
          className="skip-link"
          href="#main"
          onClick={(e) => {
            e.preventDefault()
            main.current?.focus()
          }}
        >
          본문으로 건너뛰기
        </a>
      )}
      <TitleBar />
      {phase === 'winpe' ? (
        <WinPe />
      ) : (
        <div className="app-body">
          <Sidebar />
          <main id="main" ref={main} tabIndex={-1} className="main">
            <div className="screen" key={screenKey}>
              <Current />
            </div>
          </main>
        </div>
      )}
      <Toaster />
    </div>
  )
}
