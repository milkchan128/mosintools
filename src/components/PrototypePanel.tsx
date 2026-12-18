import { useRef } from 'react'
import { useSetup } from '../state/SetupContext'
import { useUi } from '../state/UiContext'
import type { FailureKey, Phase } from '../types'
import { Button, Segmented, SwitchRow } from './controls'

const failures: { key: FailureKey; label: string }[] = [
  { key: 'copy', label: '설치 파일 복사 실패' },
  { key: 'app', label: '앱 1개 설치 실패' },
  { key: 'driver', label: '드라이버 1개 설치 실패' },
]

const jumps: { phase: Phase; label: string }[] = [
  { phase: 'prepare', label: '설치 준비' },
  { phase: 'winpe', label: 'WinPE 설치' },
  { phase: 'setup', label: '새 Windows' },
]

/** 검토하는 사람을 위한 조작판. 실제 제품에는 들어가지 않는다. */
export function PrototypePanel() {
  const { scenario, setScenario, enterPhase, reset } = useSetup()
  const { navigate, notify } = useUi()
  const panel = useRef<HTMLDivElement>(null)

  const jump = (phase: Phase) => {
    panel.current?.hidePopover()
    enterPhase(phase)
    navigate('reinstall')
  }

  return (
    <div
      id="prototype-panel"
      ref={panel}
      popover="auto"
      className="proto-panel"
      role="dialog"
      aria-label="프로토타입 조작"
    >
      <p className="proto-note">
        화면 흐름을 확인하는 시제품입니다. 포맷, 재부팅, 다운로드, 설치는 실행되지 않고 PC 정보도 예시입니다. 선택한 ISO는 읽기만 합니다.
      </p>
      <div className="proto-group">
        <span className="proto-label">진행 속도</span>
        <Segmented
          label="진행 속도"
          value={String(scenario.speed) as '1' | '4'}
          options={[
            { value: '1', label: '1배' },
            { value: '4', label: '4배' },
          ]}
          onChange={(v) => setScenario({ ...scenario, speed: Number(v) as 1 | 4 })}
        />
      </div>
      <div className="proto-group">
        <span className="proto-label">오류 재현 (첫 시도만 실패)</span>
        {failures.map(({ key, label }) => (
          <SwitchRow
            key={key}
            label={label}
            checked={scenario.failures[key]}
            onChange={(on) =>
              setScenario({ ...scenario, failures: { ...scenario.failures, [key]: on } })
            }
          />
        ))}
      </div>
      <div className="proto-group">
        <span className="proto-label">화면 바로 열기</span>
        <div className="proto-jumps">
          {jumps.map(({ phase, label }) => (
            <Button key={phase} size="sm" onClick={() => jump(phase)}>
              {label}
            </Button>
          ))}
        </div>
      </div>
      <Button
        size="sm"
        variant="quiet"
        onClick={() => {
          panel.current?.hidePopover()
          reset()
          navigate('home')
          notify('모든 선택을 처음 상태로 되돌렸습니다.')
        }}
      >
        처음 상태로 되돌리기
      </Button>
    </div>
  )
}
