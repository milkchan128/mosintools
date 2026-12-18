import { useEffect, useRef, useState } from 'react'
import { Copy, RotateCw, Trash2 } from 'lucide-react'
import { Button, Segmented, SwitchRow, vars } from '../components/controls'
import { Mark } from '../components/Mark'
import { formatDateTime, formatTime } from '../core/format'
import { useSetup } from '../state/SetupContext'
import { useUi } from '../state/UiContext'
import type { LogLevel, ThemeChoice } from '../types'

const themes: { value: ThemeChoice; label: string }[] = [
  { value: 'system', label: '시스템 설정' },
  { value: 'light', label: '라이트' },
  { value: 'dark', label: '다크' },
]
const levelLabel: Record<LogLevel, string> = { info: '정보', warn: '주의', error: '오류' }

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

function Updates() {
  const { log } = useSetup()
  const [auto, setAuto] = useState(true)
  const [channel, setChannel] = useState<'stable' | 'beta'>('stable')
  const [state, setState] = useState<'idle' | 'checking' | 'latest'>('idle')
  const [checkedAt, setCheckedAt] = useState<Date | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])

  const check = () => {
    setState('checking')
    timer.current = setTimeout(() => {
      setState('latest')
      setCheckedAt(new Date())
      log('info', '앱 업데이트를 확인했습니다. 최신 버전입니다. (시뮬레이션)')
    }, 1600)
  }

  return (
    <section className="block">
      <h2>앱 업데이트</h2>
      <div className="row-list">
        <SwitchRow
          label="자동으로 업데이트"
          description="MosinTools를 켤 때 새 버전을 확인하고 설치합니다."
          checked={auto}
          onChange={setAuto}
        />
        <div className="setting-row">
          <span className="switch-text">
            <span className="switch-label">받을 버전</span>
            <span className="hint">베타는 새 기능을 먼저 쓸 수 있지만 오류가 있을 수 있습니다.</span>
          </span>
          <Segmented
            label="받을 버전"
            value={channel}
            options={[
              { value: 'stable', label: '정식' },
              { value: 'beta', label: '베타' },
            ]}
            onChange={setChannel}
          />
        </div>
        <div className="setting-row">
          <span className="switch-text" role="status">
            <span className="switch-label swap-in" key={state}>
              {state === 'checking' ? '확인하는 중…' : state === 'latest' ? '최신 버전입니다' : '버전 0.1.0'}
            </span>
            <span className="hint num">
              {checkedAt ? `${formatDateTime(checkedAt)}에 확인함` : '이번 실행에서는 아직 확인하지 않았습니다.'}
            </span>
          </span>
          <Button size="sm" onClick={check} disabled={state === 'checking'}>
            <RotateCw aria-hidden="true" className={state === 'checking' ? 'icon-spin' : 'icon-spin-hover'} />
            업데이트 확인
          </Button>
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
              MosinTools <span className="num">0.1.0</span>
            </p>
            <p className="hint">
              프론트엔드 프로토타입입니다. 화면에 나오는 PC, 디스크, 앱, 드라이버 정보는 모두 예시입니다.
            </p>
          </div>
        </div>
      </section>
    </div>
  )
}
