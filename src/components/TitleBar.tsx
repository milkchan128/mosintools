import { FlaskConical } from 'lucide-react'
import { useUi } from '../state/UiContext'
import { Mark } from './Mark'
import { PrototypePanel } from './PrototypePanel'

const captions = [
  { label: '최소화', path: 'M0 5h10' },
  { label: '최대화', path: 'M.5.5h9v9h-9z' },
  { label: '닫기', path: 'M0 0l10 10M10 0L0 10' },
]

export function TitleBar() {
  const { notify } = useUi()
  return (
    <header className="titlebar">
      <span className="titlebar-name" translate="no">
        <Mark />
        MosinTools
      </span>
      <button type="button" className="proto-button" popoverTarget="prototype-panel">
        <FlaskConical aria-hidden="true" />
        <span>
          프로토타입<span className="proto-long">: 실제로 설치하지 않습니다</span>
        </span>
      </button>
      <PrototypePanel />
      <div className="captions">
        {captions.map(({ label, path }) => (
          <button
            key={label}
            type="button"
            className="caption"
            aria-label={label}
            onClick={() => notify('프로토타입에서는 창 조작 단추가 동작하지 않습니다.')}
          >
            <svg viewBox="0 0 10 10" width="10" height="10" aria-hidden="true">
              <path d={path} />
            </svg>
          </button>
        ))}
      </div>
    </header>
  )
}
