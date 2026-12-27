import { useEffect, useRef, useState } from 'react'
import type { Update } from '@tauri-apps/plugin-updater'
import { Copy, Download, RotateCw, Trash2 } from 'lucide-react'
import { About, useVersion } from '../components/About'
import { Button, Segmented, SwitchRow, vars } from '../components/controls'
import { SettingsFile } from '../components/SettingsFile'
import { formatDateTime, formatTime } from '../core/format'
import { errorText } from '../services/api'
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
      <h2>일반</h2>
      <div className="panel row-list">
        <div className="setting-row">
          <span className="switch-text">
            <span className="switch-label">화면 색</span>
            <span className="hint">‘시스템 설정’은 Windows의 밝은 모드와 어두운 모드를 따릅니다.</span>
          </span>
          <Segmented
            label="화면 색"
            value={theme}
            options={themes}
            onChange={(value, target) => {
              const box = target.closest('label')!.getBoundingClientRect()
              setTheme(value, { x: box.x + box.width / 2, y: box.y + box.height / 2 })
            }}
          />
        </div>
        <div className="setting-row">
          <span className="switch-text">
            <span className="switch-label">사용 방법</span>
            <span className="hint">메뉴와 단추의 위치를 하나씩 짚어 가며 알려 줍니다.</span>
          </span>
          <Button size="sm" onClick={openTutorial}>
            다시 보기
          </Button>
        </div>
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
      <div className="panel row-list">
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
        <p className="hint">{level === 'all' ? '기록된 로그가 없습니다.' : `‘${levelLabel[level]}’ 로그가 없습니다.`}</p>
      )}
    </section>
  )
}

export function Settings() {
  const { route } = useUi()
  return (
    <div className="page settings">
      <header className="page-head">
        <h1>설정</h1>
      </header>
      <General />
      <SettingsFile />
      <Updates />
      <section className="block">
        <h2>정보</h2>
        <div className="panel about" data-tour="about">
          <About />
        </div>
      </section>
      <Logs focusOnOpen={route.param === 'logs'} />
    </div>
  )
}
