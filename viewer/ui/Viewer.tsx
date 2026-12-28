import { useCallback, useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { ChartColumn, CircleAlert, MonitorSmartphone, RotateCw, ScrollText } from 'lucide-react'
import { Button, TextField, vars } from '../../src/components/controls'
import { Mark } from '../../src/components/Mark'
import { Captions } from '../../src/components/TitleBar'
import { api } from './api'
import { formatAgo } from './labels'
import { OverviewScreen } from './Overview'
import { ProblemsScreen } from './Problems'
import { InstallsScreen, LogsScreen } from './Records'

type Screen = 'overview' | 'problems' | 'logs' | 'installs'

const items: { id: Screen; label: string; icon: ReactNode }[] = [
  { id: 'overview', label: '사용 통계', icon: <ChartColumn aria-hidden="true" /> },
  { id: 'problems', label: '오류', icon: <CircleAlert aria-hidden="true" /> },
  { id: 'logs', label: '로그', icon: <ScrollText aria-hidden="true" /> },
  { id: 'installs', label: '사용자 PC', icon: <MonitorSmartphone aria-hidden="true" /> },
]

/** 켜 두는 동안 새 기록을 받아 오는 간격(ms) */
const INTERVAL = 60_000

function KeyForm({ onSaved }: { onSaved: () => void }) {
  const [key, setKey] = useState('')
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)
  const save = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(undefined)
    try {
      await api.saveKey(key)
      onSaved()
    } catch (reason) {
      setError(String(reason))
    }
    setBusy(false)
  }
  return (
    <main className="boot">
      <Mark size={56} />
      <form className="key-form" onSubmit={(e) => void save(e)}>
        <h1>관리자 키를 입력해 주세요</h1>
        <TextField
          label="관리자 키"
          type="password"
          hint="키는 이 PC의 사용자 폴더(.mosintools\admin.key)에만 저장합니다."
          error={error}
          value={key}
          onChange={(e) => setKey(e.target.value)}
        />
        <Button type="submit" variant="primary" disabled={!key.trim() || busy}>
          연결하기
        </Button>
      </form>
    </main>
  )
}

export function Viewer() {
  const [hasKey, setHasKey] = useState<boolean>()
  const [screen, setScreen] = useState<Screen>('overview')
  const [install, setInstall] = useState('')
  const [revision, setRevision] = useState(0)
  const [syncedAt, setSyncedAt] = useState(0)
  const [syncing, setSyncing] = useState(false)
  const [error, setError] = useState('')
  const [waiting, setWaiting] = useState(0)
  const running = useRef(false)

  const refresh = useCallback(() => setRevision((n) => n + 1), [])

  const sync = useCallback(async () => {
    if (running.current) return
    running.current = true
    setSyncing(true)
    try {
      if (await api.sync()) refresh()
      setError('')
    } catch (reason) {
      setError(String(reason))
    }
    setSyncedAt((await api.status()).syncedAt)
    setSyncing(false)
    running.current = false
  }, [refresh])

  useEffect(() => {
    void api.status().then((s) => {
      setHasKey(s.hasKey)
      setSyncedAt(s.syncedAt)
    })
  }, [])

  useEffect(() => {
    if (!hasKey) return
    void sync()
    const timer = setInterval(() => void sync(), INTERVAL)
    return () => clearInterval(timer)
  }, [hasKey, sync])

  useEffect(() => {
    void api.problems().then((list) => setWaiting(list.filter((p) => !p.resolved).length)).catch(() => {})
  }, [revision])

  const openInstall = (id: string) => {
    setInstall(id)
    setScreen('logs')
  }

  return (
    <div className="app">
      <header className="titlebar" data-tauri-drag-region="deep">
        <span className="titlebar-name" translate="no">
          <Mark />
          MosinTools Viewer
        </span>
        <Captions />
      </header>
      {hasKey === false && <KeyForm onSaved={() => setHasKey(true)} />}
      {hasKey && (
        <div className="app-body">
          <nav className="sidebar" aria-label="주 메뉴" style={vars({ '--index': items.findIndex((i) => i.id === screen) })}>
            <div className="nav-list">
              <span className="nav-thumb" aria-hidden="true" />
              {items.map(({ id, label, icon }) => (
                <button
                  key={id}
                  type="button"
                  className="nav-item"
                  title={label}
                  aria-current={id === screen ? 'page' : undefined}
                  onClick={() => {
                    setInstall('')
                    setScreen(id)
                  }}
                >
                  {icon}
                  <span>{label}</span>
                  {id === 'problems' && waiting > 0 && <span className="nav-count num">{waiting}</span>}
                </button>
              ))}
            </div>
            <div className="sidebar-foot sync">
              <p className={error ? 'sync-error' : 'hint'} role="status">
                {error || (syncing ? '기록을 받는 중…' : syncedAt ? `${formatAgo(syncedAt)}에 받음` : '아직 받지 않음')}
              </p>
              <Button size="sm" disabled={syncing} onClick={() => void sync()}>
                <RotateCw aria-hidden="true" className={syncing ? 'icon-spin' : 'icon-spin-hover'} />
                새 기록 받기
              </Button>
            </div>
          </nav>
          <main className="main">
            <div className="screen" key={screen}>
              {screen === 'overview' && <OverviewScreen revision={revision} />}
              {screen === 'problems' && <ProblemsScreen revision={revision} onChanged={refresh} openInstall={openInstall} />}
              {screen === 'logs' && <LogsScreen revision={revision} install={install} openInstall={openInstall} />}
              {screen === 'installs' && <InstallsScreen revision={revision} openInstall={openInstall} />}
            </div>
          </main>
        </div>
      )}
    </div>
  )
}
