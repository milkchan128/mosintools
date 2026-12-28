import { useEffect, useRef, useState } from 'react'
import type { Update } from '@tauri-apps/plugin-updater'
import { Copy, Download, RotateCw, Trash2 } from 'lucide-react'
import { t } from '../i18n'
import { About, useVersion } from '../components/About'
import { ConsentDetails, ConsentSwitch } from '../components/ConsentFields'
import { Button, Segmented, SwitchRow, vars } from '../components/controls'
import { formatDateTime, formatTime } from '../core/format'
import { api, errorText } from '../services/api'
import { findUpdate, installUpdate, isAutoUpdate, setAutoUpdate } from '../services/updater'
import { useSetup } from '../state/SetupContext'
import { useUi } from '../state/UiContext'
import type { LogLevel, ThemeChoice } from '../types'

const themes: { value: ThemeChoice; label: string }[] = [
  { value: 'system', label: '시스템 설정' },
  { value: 'light', label: '라이트' },
  { value: 'dark', label: '다크' },
]
const levelLabel: Record<LogLevel, string> = { info: '정보', warn: '주의', error: '오류' }

function General() {
  const { theme, setTheme, openTutorial } = useUi()
  return (
    <section className="block">
      <h2>{t('일반')}</h2>
      <div className="panel row-list">
        <div className="setting-row">
          <span className="switch-text">
            <span className="switch-label">{t('화면 색')}</span>
            <span className="hint">{t('‘시스템 설정’은 Windows의 밝은 모드와 어두운 모드를 따릅니다.')}</span>
          </span>
          <Segmented
            label={t('화면 색')}
            value={theme}
            options={themes.map((item) => ({ ...item, label: t(item.label) }))}
            onChange={(value, target) => {
              const box = target.closest('label')!.getBoundingClientRect()
              setTheme(value, { x: box.x + box.width / 2, y: box.y + box.height / 2 })
            }}
          />
        </div>
        <div className="setting-row">
          <span className="switch-text">
            <span className="switch-label">{t('사용 방법')}</span>
            <span className="hint">{t('메뉴와 단추의 위치를 하나씩 짚어 가며 알려 줍니다.')}</span>
          </span>
          <Button size="sm" onClick={openTutorial}>
            {t('다시 보기')}
          </Button>
        </div>
      </div>
    </section>
  )
}

function Privacy() {
  const { notify } = useUi()
  const [share, setShare] = useState(false)
  useEffect(() => void api.getConsent().then((saved) => setShare(saved === true)).catch(() => {}), [])

  const change = async (next: boolean) => {
    setShare(next)
    try {
      await api.setConsent(next)
    } catch (error) {
      setShare(!next)
      notify(errorText(error))
    }
  }

  return (
    <section className="block">
      <h2>{t('정보 제공')}</h2>
      <div className="panel row-list consent">
        <ConsentSwitch share={share} onChange={(next) => void change(next)} />
        <ConsentDetails />
      </div>
    </section>
  )
}

type UpdateState =
  | { step: 'idle' | 'checking' | 'latest' }
  | { step: 'found'; update: Update }
  | { step: 'installing'; progress: number }
  | { step: 'failed'; reason: string }

function Updates() {
  const { log, phase } = useSetup()
  const version = useVersion()
  const [auto, setAuto] = useState(isAutoUpdate)
  const [state, setState] = useState<UpdateState>({ step: 'idle' })
  const [checkedAt, setCheckedAt] = useState<Date | null>(null)
  const busy = state.step === 'checking' || state.step === 'installing'

  const fail = (error: unknown) => {
    const reason = errorText(error)
    setState({ step: 'failed', reason })
    log('error', t('업데이트하지 못했습니다. {reason}', { reason }))
  }

  const check = async () => {
    setState({ step: 'checking' })
    try {
      const update = await findUpdate()
      setState(update ? { step: 'found', update } : { step: 'latest' })
      setCheckedAt(new Date())
    } catch (error) {
      fail(error)
    }
  }

  const install = async (update: Update) => {
    setState({ step: 'installing', progress: 0 })
    log('info', t('새 버전 {version}을 설치합니다.', { version: update.version }))
    try {
      await installUpdate(update, (progress) => setState({ step: 'installing', progress }))
    } catch (error) {
      fail(error)
    }
  }

  const titles: Record<UpdateState['step'], string> = {
    idle: t('버전 {version}', { version }),
    checking: t('확인하는 중…'),
    latest: t('최신 버전입니다'),
    found: state.step === 'found' ? t('새 버전 {version}이 있습니다', { version: state.update.version }) : '',
    installing: state.step === 'installing' ? t('새 버전을 받는 중… {percent}%', { percent: Math.round(state.progress * 100) }) : '',
    failed: t('업데이트하지 못했습니다'),
  }

  return (
    <section className="block">
      <h2>{t('앱 업데이트')}</h2>
      <div className="panel row-list">
        <SwitchRow
          label={t('자동으로 업데이트')}
          description={t('MosinTools를 켤 때 새 버전을 확인하고 설치합니다. 재설치를 진행하는 중에는 업데이트하지 않습니다.')}
          checked={auto}
          onChange={(on) => {
            setAutoUpdate(on)
            setAuto(on)
          }}
        />
        <div className="setting-row">
          <span className="switch-text" role="status">
            <span className="switch-label swap-in" key={state.step}>
              {titles[state.step]}
            </span>
            <span className="hint num">
              {state.step === 'failed'
                ? state.reason
                : state.step === 'found'
                  ? t('설치하면 앱이 닫혔다가 다시 열립니다.')
                  : checkedAt
                    ? t('{time}에 확인함', { time: formatDateTime(checkedAt) })
                    : t('단추를 누르면 새 버전을 바로 확인합니다.')}
            </span>
          </span>
          {state.step === 'found' ? (
            <Button
              size="sm"
              variant="primary"
              disabled={phase !== 'configure'}
              onClick={() => void install(state.update)}
            >
              <Download aria-hidden="true" className="icon-drop" />
              {t('지금 업데이트')}
            </Button>
          ) : (
            <Button size="sm" onClick={() => void check()} disabled={busy}>
              <RotateCw aria-hidden="true" className={busy ? 'icon-spin' : 'icon-spin-hover'} />
              {t('업데이트 확인')}
            </Button>
          )}
        </div>
      </div>
    </section>
  )
}

function Logs({ focusOnOpen }: { focusOnOpen: boolean }) {
  const { logs, clearLogs } = useSetup()
  const { notify } = useUi()
  const [level, setLevel] = useState<LogLevel | 'all'>('all')
  const section = useRef<HTMLElement>(null)
  const shown = logs.filter((l) => level === 'all' || l.level === level).toReversed()

  useEffect(() => {
    if (focusOnOpen) section.current?.scrollIntoView({ block: 'start' })
  }, [focusOnOpen])

  const copy = async () => {
    const text = shown.map((l) => `${formatTime(l.at)} [${t(levelLabel[l.level])}] ${l.message}`).join('\n')
    try {
      await navigator.clipboard.writeText(text)
      notify(t('로그 {n}줄을 복사했습니다.', { n: shown.length }))
    } catch {
      notify(t('복사하지 못했습니다. 로그를 직접 선택해 복사해 주세요.'))
    }
  }

  return (
    <section className="block" ref={section} id="logs">
      <div className="list-head">
        <h2>{t('로그')}</h2>
        <Segmented
          label={t('로그 종류')}
          value={level}
          options={[
            { value: 'all', label: t('전체') },
            { value: 'warn', label: t('주의') },
            { value: 'error', label: t('오류') },
          ]}
          onChange={setLevel}
        />
        <Button size="sm" variant="quiet" onClick={copy} disabled={!shown.length}>
          <Copy aria-hidden="true" />
          {t('복사')}
        </Button>
        <Button
          size="sm"
          variant="quiet"
          disabled={!logs.length}
          onClick={() => {
            clearLogs()
            notify(t('로그를 비웠습니다.'))
          }}
        >
          <Trash2 aria-hidden="true" />
          {t('비우기')}
        </Button>
      </div>
      {shown.length ? (
        <ol className="log" key={level} tabIndex={0} aria-label={t('로그 내용')}>
          {shown.map((l, i) => (
            <li key={l.id} data-level={l.level} style={vars({ '--i': Math.min(i, 8) })}>
              <time dateTime={l.at.toISOString()}>{formatTime(l.at)}</time>
              <span className="log-level">{t(levelLabel[l.level])}</span>
              <span>{l.message}</span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="hint">{level === 'all' ? t('기록된 로그가 없습니다.') : t('‘{level}’ 로그가 없습니다.', { level: t(levelLabel[level]) })}</p>
      )}
    </section>
  )
}

export function Settings() {
  const { route } = useUi()
  return (
    <div className="page settings">
      <header className="page-head">
        <h1>{t('설정')}</h1>
      </header>
      <General />
      <Updates />
      <Privacy />
      <section className="block">
        <h2>{t('앱 정보')}</h2>
        <div className="panel about" data-tour="about">
          <About />
        </div>
      </section>
      <Logs focusOnOpen={route.param === 'logs'} />
    </div>
  )
}
