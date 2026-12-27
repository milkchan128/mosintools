import { CircleHelp, Copy } from 'lucide-react'
import { t } from '../i18n'
import { useDevice } from '../state/device'
import { useUi } from '../state/UiContext'
import { Button, vars } from './controls'

/** 맞는 드라이버를 확인하지 못한 장치. 설치 결과와 섞이지 않게 항상 따로 보여 준다. */
export function UnknownDevices() {
  const { notify } = useUi()
  const { unknown } = useDevice()
  if (!unknown.length) return null

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      notify(t('하드웨어 ID를 복사했습니다.'))
    } catch {
      notify(t('복사하지 못했습니다. 하드웨어 ID를 직접 선택해 복사해 주세요.'))
    }
  }

  return (
    <section className="block">
      <h2>{t('확인이 필요한 장치 {n}개', { n: unknown.length })}</h2>
      <p className="block-lead">
        {t('Windows가 제대로 쓰지 못하고 있는 장치입니다. 제조사 지원 페이지에서 하드웨어 ID로 드라이버를 찾아보세요.')}
      </p>
      <ul className="unknown-list">
        {unknown.map((d, i) => (
          <li key={d.id} style={vars({ '--i': Math.min(i, 8) })}>
            <CircleHelp aria-hidden="true" />
            <div>
              <span className="unknown-name">{d.name || t('알 수 없는 장치')}</span>
              <span className="hint">
                {d.problem === 28 ? t('드라이버가 설치되지 않았습니다.') : t('장치 관리자 오류 코드 {problem}', { problem: d.problem })}
              </span>
              <code translate="no">{d.hardwareId || d.id}</code>
            </div>
            <Button
              size="sm"
              variant="quiet"
              aria-label={t('{name} 하드웨어 ID 복사', { name: d.name || t('알 수 없는 장치') })}
              onClick={() => copy(d.hardwareId || d.id)}
            >
              <Copy aria-hidden="true" />
              {t('ID 복사')}
            </Button>
          </li>
        ))}
      </ul>
    </section>
  )
}
