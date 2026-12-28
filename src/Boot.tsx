import { useCallback, useEffect, useRef, useState } from 'react'
import { getLang, isLang, setLang, t, useLang } from './i18n'
import { App } from './App'
import { Button } from './components/controls'
import { Mark } from './components/Mark'
import { TitleBar } from './components/TitleBar'
import { api, errorText } from './services/api'
import type { SavedLog } from './services/api'
import { track } from './services/telemetry'
import { updateOnStart } from './services/updater'
import { coverScreen, uncoverScreen } from './services/window'
import { loadPc } from './state/device'
import { SetupProvider } from './state/SetupContext'
import type { ResumeConfig } from './core/buildTasks'
import { markTutorialSeen, UiProvider } from './state/UiContext'
import type { DriverMode } from './types'

interface BootData {
  resume: ResumeConfig | null
  leftover: boolean
  logs: SavedLog[]
}

const driverModes: DriverMode[] = ['auto', 'backup', 'windows-update', 'none']

function readResume(value: Awaited<ReturnType<typeof api.loadResume>>): ResumeConfig | null {
  if (!value) return null
  const { appIds, driverMode, refreshDesktop, language } = (value.config ?? {}) as Partial<ResumeConfig>
  return {
    appIds: Array.isArray(appIds) ? appIds.filter((id) => typeof id === 'string') : [],
    driverMode: driverModes.find((m) => m === driverMode) ?? 'none',
    refreshDesktop: refreshDesktop === true,
    language: isLang(language) ? language : getLang(),
  }
}

/** PC 정보를 읽고, 켤 때 할 일을 정한 뒤 화면을 연다. */
export function Boot() {
  const [data, setData] = useState<BootData>()
  // 언어를 바꾸면 앱 전체를 새 언어로 다시 그린다.
  useLang()
  /** 언어를 바꿔도 따라가게 문장이 아니라 만드는 법을 담는다. */
  const [message, setMessage] = useState(() => () => t('PC 정보를 읽고 있습니다'))
  const [error, setError] = useState<string>()
  /** 새 Windows에서 이어 하는 중이면 처음부터 화면 전체를 덮는다. */
  const [covered, setCovered] = useState(false)
  const started = useRef(false)

  const start = useCallback(async () => {
    setError(undefined)
    try {
      const [saved, leftover, logs] = await Promise.all([api.loadResume(), api.hasLeftover(), api.readLogs()])
      const resume = readResume(saved)
      if (resume) {
        // 새 Windows에서 이어 하는 사람은 이미 써 본 사람이다.
        markTutorialSeen()
        setCovered(true)
        // 저장해 둔 언어는 재설치하면서 지워졌으므로 넘겨받은 언어를 쓴다.
        setLang(resume.language)
        setMessage(() => () => t('새 Windows를 확인하고 있습니다'))
        // 덮지 못해도 설정은 이어 갈 수 있다.
        await coverScreen().catch(() => {})
      }
      // 재설치를 잇는 중에는 앱을 바꾸지 않는다.
      const update = async () => {
        if (resume || leftover) return
        let version = ''
        try {
          await updateOnStart(
            (next) => {
              version = next
              setMessage(() => () => t('새 버전 {version}을 받고 있습니다', { version }))
            },
            (progress) =>
              setMessage(() => () =>
                progress < 1
                  ? `${t('새 버전 {version}을 받고 있습니다', { version })} (${Math.round(progress * 100)}%)`
                  : t('새 버전을 설치하고 있습니다'),
              ),
          )
        } catch (cause) {
          const entry = { at: new Date().toISOString(), level: 'warn', message: t('새 버전을 확인하지 못했습니다. {reason}', { reason: errorText(cause) }) } as const
          logs.push(entry)
          void api.appendLog(entry)
          track({ kind: 'log', level: entry.level, message: entry.message })
        }
      }
      await Promise.all([loadPc(), update()])
      setData({ resume, leftover, logs })
    } catch (cause) {
      setError(errorText(cause))
      track({ kind: 'error', name: 'boot', message: errorText(cause) })
      setCovered(false)
      await uncoverScreen().catch(() => {})
    }
  }, [])

  useEffect(() => {
    if (started.current) return
    started.current = true
    void start()
  }, [start])

  if (!data) {
    return (
      <div className={covered ? 'app boot-cover' : 'app'}>
        {!covered && <TitleBar />}
        <main className="boot">
          <Mark size={64} />
          {error ? (
            <div className="boot-error" role="alert">
              <h1>{t('PC 정보를 읽지 못했습니다')}</h1>
              <p className="hint">{error}</p>
              <Button variant="primary" onClick={() => void start()}>
                {t('다시 시도')}
              </Button>
            </div>
          ) : (
            <p role="status">{message()}</p>
          )}
        </main>
      </div>
    )
  }
  return (
    <UiProvider start={data.resume ? 'reinstall' : 'home'} welcome={!data.resume && !data.leftover}>
      <SetupProvider resume={data.resume} savedLogs={data.logs}>
        <App leftover={data.leftover && !data.resume} />
      </SetupProvider>
    </UiProvider>
  )
}
