import { useState } from 'react'
import { FileCog } from 'lucide-react'
import { planErase } from '../core/diskPlan'
import { SETTINGS_FILE_NAME } from '../core/settingsFile'
import { useDevice } from '../state/device'
import { useUi } from '../state/UiContext'
import { AppIcon } from './AppIcon'
import { Button, Dialog } from './controls'
import { DiskStrip } from './DiskStrip'

const sampleApps = ['Google.Chrome', 'Kakao.KakaoTalk', 'Discord.Discord', 'Valve.Steam', 'Daum.PotPlayer', 'Bandisoft.Bandizip']

function Order() {
  return (
    <ol className="tour-order">
      <li>Windows, 앱, 지울 디스크를 고릅니다.</li>
      <li>설치 파일 준비가 끝나면 재부팅합니다.</li>
      <li>새 Windows가 켜지면 앱과 드라이버를 이어서 설치합니다.</li>
    </ol>
  )
}

function ErasePreview() {
  const disk = useDevice().disks.find((d) => d.isCurrentSystem)
  return disk ? <DiskStrip partitions={planErase(disk, 'windows')} label="C:만 새로 설치할 때 지워지는 영역" size="lg" /> : null
}

const steps = [
  {
    title: 'USB 없이 Windows를 다시 설치합니다',
    text: '고르는 일은 처음에 모두 끝내고, 나머지는 MosinTools가 이어서 합니다.',
    Art: Order,
  },
  {
    title: '빨간 빗금은 지워지는 곳입니다',
    text: '이 영역의 자료는 되돌릴 수 없으니 먼저 다른 곳에 백업해 주세요. ‘지금 재부팅’을 누르기 전까지는 자료를 지우지 않고, 언제든 취소할 수 있습니다.',
    Art: ErasePreview,
  },
  {
    title: '앱과 드라이버만 설치할 수도 있습니다',
    text: '재설치하지 않으려면 ‘드라이버 및 앱’을 여세요. 필요한 항목만 골라 설치하거나 업데이트합니다.',
    Art: () => (
      <div className="tour-apps">
        {sampleApps.map((id) => (
          <AppIcon key={id} id={id} />
        ))}
      </div>
    ),
  },
  {
    title: '고른 설정은 파일로 남길 수 있습니다',
    text: '‘설정’에서 저장해 두면 다음 재설치나 다른 PC에서 그대로 불러옵니다. 비밀번호와 제품 키는 파일에 넣지 않습니다.',
    Art: () => (
      <p className="tour-file" translate="no">
        <FileCog aria-hidden="true" />
        {SETTINGS_FILE_NAME}
      </p>
    ),
  },
]

/** 처음 켰을 때 한 번 보여 주는 사용 방법. 설정에서 다시 열 수 있다. */
export function Tutorial() {
  const { closeTutorial } = useUi()
  const [step, setStep] = useState(0)
  const { title, text, Art } = steps[step]
  const last = step === steps.length - 1
  return (
    <Dialog
      open
      size="lg"
      title={title}
      confirmLabel={last ? '시작하기' : '다음'}
      cancelLabel={last ? undefined : '건너뛰기'}
      keepOpen
      aside={
        <>
          <span className="hint num" aria-label={`${steps.length}단계 중 ${step + 1}단계`}>
            {step + 1} / {steps.length}
          </span>
          {step > 0 && (
            <Button variant="quiet" onClick={() => setStep(step - 1)}>
              이전
            </Button>
          )}
        </>
      }
      onClose={closeTutorial}
      onConfirm={() => (last ? closeTutorial() : setStep(step + 1))}
    >
      <div className="tour" key={step} aria-live="polite">
        <p>{text}</p>
        <Art />
      </div>
    </Dialog>
  )
}
