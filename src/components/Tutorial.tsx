import { useEffect, useId, useRef, useState } from 'react'
import { t } from '../i18n'
import { placeCard } from '../core/tour'
import type { Box } from '../core/tour'
import { useUi } from '../state/UiContext'
import type { Screen } from '../state/UiContext'
import { Button, vars } from './controls'

interface Step {
  screen: Screen
  param?: string
  /** 비출 요소의 data-tour 값 */
  target: string
  title: string
  text: string
}

const steps: Step[] = [
  {
    screen: 'home',
    target: 'menu',
    title: '할 일은 이 메뉴에서 고릅니다',
    text: 'Windows를 새로 설치하거나, 앱만 설치하거나, 정품 인증을 확인할 수 있습니다.',
  },
  {
    screen: 'home',
    target: 'disk',
    title: '재설치하면 C:가 새로 바뀝니다',
    text: '보라색이 새 Windows가 들어갈 자리입니다. 이 자리에 있던 자료는 지워지므로 중요한 파일은 먼저 다른 곳에 백업해 주세요.',
  },
  {
    screen: 'reinstall',
    target: 'steps',
    title: '재설치는 여섯 단계로 정합니다',
    text: 'Windows 버전부터 지울 디스크까지 차례대로 고릅니다. 지나온 단계는 눌러서 언제든 다시 고칠 수 있습니다.',
  },
  {
    screen: 'reinstall',
    target: 'step-2',
    title: '고른 설정은 파일로 남길 수 있습니다',
    text: '2단계 맨 위에서 저장하면 다음 재설치나 다른 PC에서 그대로 불러올 수 있습니다. 비밀번호와 제품 키는 저장하지 않습니다.',
  },
  {
    screen: 'reinstall',
    target: 'next',
    title: '다 골랐으면 ‘다음’을 누릅니다',
    text: '잘 모르는 항목은 그대로 두어도 됩니다. 준비를 마치고 ‘지금 재부팅’을 누르기 전까지는 자료를 지우지 않습니다.',
  },
  {
    screen: 'manage',
    param: 'apps',
    target: 'pick',
    title: '앱만 설치할 수도 있습니다',
    text: '목록에서 필요한 앱을 체크합니다. 분류를 누르거나 이름으로 검색하면 빨리 찾을 수 있습니다.',
  },
  {
    screen: 'manage',
    param: 'apps',
    target: 'install',
    title: '고른 앱은 여기서 한 번에 설치합니다',
    text: '앱을 하나 이상 체크하면 누를 수 있습니다. 설치하는 동안 다른 화면을 봐도 계속 진행됩니다.',
  },
  {
    screen: 'settings',
    target: 'about',
    title: '문제가 생기면 여기를 누르세요',
    text: '‘문제 신고’에서 알려 주시면 됩니다. 이때 버전을 함께 적어 주세요. 이 안내는 설정의 ‘사용 방법’에서 다시 볼 수 있습니다.',
  },
]

/** 테두리가 요소에 붙지 않게 조금 넓게 비춘다. */
const PAD = 6

/** 같은 이름이 여러 곳에 있으면 지금 보이는 것을 고른다. */
const findTarget = (name: string) =>
  [...document.querySelectorAll<HTMLElement>(`[data-tour="${name}"]`)].find((el) => el.getClientRects().length > 0)

function boxOf(element: HTMLElement): Box {
  const rect = element.getBoundingClientRect()
  const x = Math.max(4, rect.left - PAD)
  const y = Math.max(4, rect.top - PAD)
  return {
    x,
    y,
    width: Math.min(window.innerWidth - 4, rect.right + PAD) - x,
    height: Math.min(window.innerHeight - 4, rect.bottom + PAD) - y,
  }
}

/** 처음 켰을 때 한 번, 실제 화면의 위치를 차례로 비추며 사용 방법을 알려 준다. 설정에서 다시 열 수 있다. */
export function Tutorial() {
  const { route, navigate, closeTutorial } = useUi()
  const [index, setIndex] = useState(0)
  const [spot, setSpot] = useState<{ box: Box | null; place: ReturnType<typeof placeCard> }>()
  const dialog = useRef<HTMLDialogElement>(null)
  const card = useRef<HTMLDivElement>(null)
  const nextButton = useRef<HTMLButtonElement>(null)
  const start = useRef(route)
  const titleId = useId()
  const step = steps[index]
  const last = index === steps.length - 1

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal()
    nextButton.current?.focus()
  }, [])

  // 화면이 들어오는 움직임이나 창 크기에 맞춰 비추는 자리가 따라가게 한다.
  useEffect(() => {
    navigate(step.screen, step.param)
    let frame = 0
    let previous = ''
    let scrolled = false
    const follow = () => {
      frame = requestAnimationFrame(follow)
      if (!card.current) return
      const element = findTarget(step.target)
      if (element && !scrolled) {
        scrolled = true
        element.scrollIntoView({ block: 'nearest' })
      }
      const box = element ? boxOf(element) : null
      const size = { width: card.current.offsetWidth, height: card.current.offsetHeight }
      const place = placeCard(box, size, { width: window.innerWidth, height: window.innerHeight })
      const key = JSON.stringify([box, place])
      if (key === previous) return
      previous = key
      setSpot({ box, place })
    }
    follow()
    return () => cancelAnimationFrame(frame)
  }, [step, navigate])

  const close = () => {
    navigate(start.current.screen, start.current.param)
    closeTutorial()
  }

  const { box, place } = spot ?? {}
  return (
    <dialog ref={dialog} className="tour" aria-labelledby={titleId} closedby="closerequest" onClose={close}>
      <div
        className="tour-spot"
        data-empty={!box || undefined}
        style={box ? { width: box.width, height: box.height, transform: `translate(${box.x}px, ${box.y}px)` } : undefined}
      />
      <div
        ref={card}
        className="tour-card"
        data-side={place?.side}
        style={vars({
          transform: `translate(${place?.x ?? 0}px, ${place?.y ?? 0}px)`,
          // 숨기면 초점을 받지 못하므로 자리를 잡을 때까지 투명하게만 둔다.
          opacity: place ? 1 : 0,
          '--arrow': `${place?.arrow ?? 0}px`,
        })}
      >
        <div className="tour-text" key={index} aria-live="polite">
          <h2 id={titleId}>{t(step.title)}</h2>
          <p>{t(step.text)}</p>
        </div>
        <div className="tour-actions">
          <span className="hint num" aria-label={t('{total}단계 중 {n}단계', { total: steps.length, n: index + 1 })}>
            {index + 1} / {steps.length}
          </span>
          {!last && (
            <Button size="sm" variant="quiet" onClick={close}>
              {t('건너뛰기')}
            </Button>
          )}
          {index > 0 && (
            <Button size="sm" onClick={() => setIndex(index - 1)}>
              {t('이전')}
            </Button>
          )}
          <Button ref={nextButton} size="sm" variant="primary" onClick={() => (last ? close() : setIndex(index + 1))}>
            {last ? t('시작하기') : t('다음')}
          </Button>
        </div>
      </div>
    </dialog>
  )
}
