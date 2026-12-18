import { CircleHelp, Copy } from 'lucide-react'
import { unknownDevices } from '../data/mock'
import { useUi } from '../state/UiContext'
import { Button, vars } from './controls'

/** 맞는 드라이버를 확인하지 못한 장치. 설치 결과와 섞이지 않게 항상 따로 보여 준다. */
export function UnknownDevices() {
  const { notify } = useUi()

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      notify('하드웨어 ID를 복사했습니다.')
    } catch {
      notify('복사하지 못했습니다. 하드웨어 ID를 직접 선택해 복사해 주세요.')
    }
  }

  return (
    <section className="block">
      <h2>확인되지 않은 장치 {unknownDevices.length}개</h2>
      <p className="block-lead">맞는 드라이버를 찾지 못했습니다. 자동으로 설치되지 않으니 직접 확인해 주세요.</p>
      <ul className="unknown-list">
        {unknownDevices.map((d, i) => (
          <li key={d.id} style={vars({ '--i': i })}>
            <CircleHelp aria-hidden="true" />
            <div>
              <span className="unknown-name">{d.name}</span>
              <span className="hint">{d.hint}</span>
              <code translate="no">{d.hardwareId}</code>
            </div>
            <Button
              size="sm"
              variant="quiet"
              aria-label={`${d.name} 하드웨어 ID 복사`}
              onClick={() => copy(d.hardwareId)}
            >
              <Copy aria-hidden="true" />
              ID 복사
            </Button>
          </li>
        ))}
      </ul>
    </section>
  )
}
