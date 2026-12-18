import { useEffect, useRef, useState } from 'react'
import type { Update } from '@tauri-apps/plugin-updater'
import { Copy, Download, RotateCw, Trash2 } from 'lucide-react'
import { Button, Segmented, SwitchRow, vars } from '../components/controls'
import { Mark } from '../components/Mark'
import { formatDateTime, formatTime } from '../core/format'
import { errorText } from '../services/api'
import { appVersion, findUpdate, installUpdate, isAutoUpdate, setAutoUpdate } from '../services/updater'
import { useSetup } from '../state/SetupContext'
import { useUi } from '../state/UiContext'
import type { LogLevel, ThemeChoice } from '../types'

const themes: { value: ThemeChoice; label: string }[] = [
  { value: 'system', label: '시스템 설정' },
  { value: 'light', label: '라이트' },
  { value: 'dark', label: '다크' },
]
const levelLabel: Record<LogLevel, string> = { info: '정보', warn: '주의', error: '오류' }

function useVersion() {
  const [version, setVersion] = useState('')
  useEffect(() => void appVersion().then(setVersion), [])
  return version
}

function ThemePicker() {
  const { theme, setTheme } = useUi()
  return (
    <fieldset className="block">
      <legend>테마</legend>
      <div className="themes">
        {themes.map(({ value, label }) => (
          <label key={value} className="theme-card">
            <input
              type="radio"
              name="theme"
              className="sr-only"
              checked={theme === value}
              onChange={(e) => {
                const box = e.target.closest('label')!.getBoundingClientRect()
                setTheme(value, { x: box.x + box.width / 2, y: box.y + box.height / 2 })
              }}
            />
            <span className="theme-art" data-art={value} aria-hidden="true">
              {(value === 'system' ? ['light', 'dark'] : [value]).map((tone) => (
                <span key={tone} className="theme-pane" data-tone={tone}>
                  <i />
                  <i />
                  <i />
                </span>
              ))}
            </span>
            <span className="theme-name">{label}</span>
          </label>
        ))}
      </div>
    </fieldset>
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
    log('error', `업데이트하지 못했습니다. ${reason}`)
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
    log('info', `새 버전 ${update.version}을 설치합니다.`)
    try {
      await installUpdate(update, (progress) => setState({ step: 'installing', progress }))
    } catch (error) {
      fail(error)
    }
  }

  const titles: Record<UpdateState['step'], string> = {
    idle: `버전 ${version}`,
    checking: '확인하는 중…',
    latest: '최신 버전입니다',
    found: state.step === 'found' ? `새 버전 ${state.update.version}이 있습니다` : '',
    installing: state.step === 'installing' ? `새 버전을 받는 중… ${Math.round(state.progress * 100)}%` : '',
    failed: '업데이트하지 못했습니다',
  }

  return (
    <section className="block">
      <h2>앱 업데이트</h2>
      <div className="row-list">
        <SwitchRow
          label="자동으로 업데이트"
          description="MosinTools를 켤 때 새 버전을 확인하고 설치합니다. 재설치를 진행하는 중에는 업데이트하지 않습니다."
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
                  ? '설치하면 앱이 닫혔다가 다시 열립니다.'
                  : checkedAt
                    ? `${formatDateTime(checkedAt)}에 확인함`
                    : '단추를 누르면 새 버전을 바로 확인합니다.'}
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
              지금 업데이트
            </Button>
          ) : (
            <Button size="sm" onClick={() => void check()} disabled={busy}>
              <RotateCw aria-hidden="true" className={busy ? 'icon-spin' : 'icon-spin-hover'} />
              업데이트 확인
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
    const text = shown.map((l) => `${formatTime(l.at)} [${levelLabel[l.level]}] ${l.message}`).join('\n')
    try {
      await navigator.clipboard.writeText(text)
      notify(`로그 ${shown.length}줄을 복사했습니다.`)
    } catch {
      notify('복사하지 못했습니다. 로그를 직접 선택해 복사해 주세요.')
    }
  }

  return (
    <section className="block" ref={section} id="logs">
      <div className="list-head">
        <h2>로그</h2>
        <Segmented
          label="로그 종류"
          value={level}
          options={[
            { value: 'all', label: '전체' },
            { value: 'warn', label: '주의' },
            { value: 'error', label: '오류' },
          ]}
          onChange={setLevel}
        />
        <Button size="sm" variant="quiet" onClick={copy} disabled={!shown.length}>
          <Copy aria-hidden="true" />
          복사
        </Button>
        <Button
          size="sm"
          variant="quiet"
          disabled={!logs.length}
          onClick={() => {
            clearLogs()
            notify('로그를 비웠습니다.')
          }}
        >
          <Trash2 aria-hidden="true" />
          비우기
        </Button>
      </div>
      {shown.length ? (
        <ol className="log" key={level} tabIndex={0} aria-label="로그 내용">
          {shown.map((l, i) => (
            <li key={l.id} data-level={l.level} style={vars({ '--i': Math.min(i, 8) })}>
              <time dateTime={l.at.toISOString()}>{formatTime(l.at)}</time>
              <span className="log-level">{levelLabel[l.level]}</span>
              <span>{l.message}</span>
            </li>
          ))}
        </ol>
      ) : (
        <div className="empty">
          <p>{level === 'all' ? '기록된 로그가 없습니다.' : `‘${levelLabel[level]}’ 로그가 없습니다.`}</p>
        </div>
      )}
    </section>
  )
}

export function Settings() {
  const { route } = useUi()
  const version = useVersion()
  return (
    <div className="page settings">
      <header className="page-head">
        <h1>설정</h1>
      </header>
      <ThemePicker />
      <Updates />
      <Logs focusOnOpen={route.param === 'logs'} />
      <section className="block about">
        <h2>프로그램 정보</h2>
        <div className="about-row">
          <span className="about-mark">
            <Mark size={32} />
          </span>
          <div>
            <p className="about-name" translate="no">
              MosinTools <span className="num">{version}</span>
            </p>
            <p className="hint">
              USB 없이 Windows를 다시 설치하고 앱과 드라이버까지 이어서 설치합니다.
            </p>
          </div>
        </div>
      </section>
    </div>
  )
}
