import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight } from 'lucide-react'
import { t } from '../../i18n'
import { Button, vars } from '../../components/controls'
import { selectedApps, windowsName } from '../../core/buildTasks'
import { validateDisk, validateIso, validateSettings } from '../../core/validate'
import { errorText } from '../../services/api'
import { useDevice } from '../../state/device'
import { useSetup } from '../../state/SetupContext'
import { useUi } from '../../state/UiContext'
import { StepApps } from './StepApps'
import { StepDisk } from './StepDisk'
import { StepDrivers } from './StepDrivers'
import { StepIso } from './StepIso'
import { StepReview } from './StepReview'
import { StepSettings } from './StepSettings'

const steps = [
  { name: 'Windows', title: '설치할 Windows', lead: '버전을 고르면 Microsoft에서 설치 파일(ISO)을 바로 받습니다.', Body: StepIso },
  { name: '기본 설정', title: '설치 방식과 기본 설정', lead: '여기서 정해 두면 새 Windows가 처음 켜질 때 한 번에 적용합니다.', Body: StepSettings },
  { name: '앱', title: '함께 설치할 앱', lead: '새 Windows가 켜지면 MosinTools가 이어서 설치합니다.', Body: StepApps },
  { name: '드라이버', title: '드라이버 설치 방법', lead: '이 PC에서 찾은 장치를 기준으로 준비합니다.', Body: StepDrivers },
  { name: '디스크', title: '설치할 디스크와 지울 범위', lead: '빨간 빗금으로 표시된 영역의 자료는 모두 삭제됩니다.', Body: StepDisk },
  { name: '확인', title: '선택한 내용 확인', lead: '시작하기 전에 지울 영역을 한 번 더 확인해 주세요.', Body: StepReview },
]

export interface StepProps {
  showErrors: boolean
  goTo: (step: number) => void
}

export function Wizard() {
  const { route, navigate, notify } = useUi()
  const { config, reached, reach, startPrepare, log } = useSetup()
  useDevice()
  const [starting, setStarting] = useState(false)
  const [showErrors, setShowErrors] = useState(false)
  const body = useRef<HTMLDivElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)

  const isoInvalid = !!validateIso(config)
  const requested = Number(route.param) || 1
  const diskInvalid = !!validateDisk(config)
  const step = isoInvalid ? 1 : Math.min(Math.max(1, requested), diskInvalid ? 5 : steps.length, reached)
  const [previous, setPrevious] = useState(step)
  const [direction, setDirection] = useState<'forward' | 'back'>('forward')
  if (previous !== step) {
    setPrevious(step)
    setDirection(step > previous ? 'forward' : 'back')
  }

  const firstRender = useRef(true)
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false
      return
    }
    body.current?.scrollTo({ top: 0 })
    heading.current?.focus({ preventScroll: true })
  }, [step])

  const settingsInvalid = !!validateSettings(config)

  const goTo = (target: number) => {
    const blocked = target > 1 && isoInvalid ? 1 : target > 2 && settingsInvalid ? 2 : target > 5 && diskInvalid ? 5 : undefined
    if (blocked) {
      setShowErrors(true)
      if (step !== blocked) navigate('reinstall', String(blocked))
      requestAnimationFrame(() =>
        body.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
      )
      return
    }
    setShowErrors(false)
    reach(target)
    navigate('reinstall', String(target))
  }

  const start = async () => {
    setStarting(true)
    try {
      await startPrepare()
    } catch (error) {
      log('error', errorText(error))
      notify(errorText(error))
      setStarting(false)
    }
  }

  const { title, lead, Body } = steps[step - 1]
  const last = step === steps.length

  return (
    <div className="wizard">
      <nav className="steps" aria-label={t('재설치 단계')} data-tour="steps">
        <ol>
          {steps.map(({ name }, i) => {
            const n = i + 1
            const state = n === step ? 'current' : n < step ? 'done' : n <= reached ? 'open' : 'locked'
            return (
              <li key={name} data-state={state} data-tour={`step-${n}`} style={vars({ '--i': i })}>
                <button
                  type="button"
                  disabled={n > reached}
                  aria-current={n === step ? 'step' : undefined}
                  onClick={() => goTo(n)}
                >
                  <span className="steps-bar" aria-hidden="true" />
                  <span className="steps-name">
                    <span className="num">{n}</span> {t(name)}
                  </span>
                </button>
              </li>
            )
          })}
        </ol>
      </nav>

      <div className="wizard-body" ref={body}>
        <div className="page wizard-page" key={step} data-direction={direction}>
          <header className="page-head">
            <h1 ref={heading} tabIndex={-1}>
              {t(title)}
            </h1>
            <p>{t(lead)}</p>
          </header>
          <Body showErrors={showErrors} goTo={goTo} />
        </div>
      </div>

      <footer className="wizard-foot">
        <p className="wizard-summary num">
          {t('{windows}, 앱 {n}개', { windows: windowsName(config), n: selectedApps(config).length })}
        </p>
        <Button
          onClick={() => goTo(step - 1)}
          disabled={step === 1}
          aria-label={step > 1 ? t('이전 단계: {name}', { name: t(steps[step - 2].name) }) : t('이전')}
        >
          <ArrowLeft aria-hidden="true" className="icon-nudge-back" />
          {t('이전')}
        </Button>
        {last ? (
          <Button
            variant="danger"
            disabled={!config.acknowledged || starting}
            aria-describedby="start-hint"
            onClick={() => void start()}
          >
            {t('재설치 시작')}
          </Button>
        ) : (
          <Button
            variant="primary"
            data-tour="next"
            onClick={() => goTo(step + 1)}
            aria-label={t('다음 단계: {name}', { name: t(steps[step].name) })}
          >
            {t('다음')}
            <ArrowRight aria-hidden="true" className="icon-nudge" />
          </Button>
        )}
      </footer>
    </div>
  )
}
