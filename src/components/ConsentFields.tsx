import { ChevronDown } from 'lucide-react'
import { t } from '../i18n'
import { SwitchRow } from './controls'

const facts = [
  { title: '보내는 내용', text: '앱 버전과 언어, Windows 버전, 프로세서·메모리·그래픽 이름, 연 화면, 설치한 앱과 작업 결과, 로그와 오류' },
  { title: '보내지 않는 내용', text: '비밀번호, 제품 키, Wi-Fi 이름. 이름, 이메일, 파일 경로는 찾아서 가린 뒤에 보냅니다.' },
  { title: '보관', text: '무작위 번호로만 구분해 인터넷 서버에 보관하고, 90일이 지나면 지웁니다.' },
]

/** 무엇을 보내는지 펼쳐 보는 설명. 설치 프로그램, 팝업, 설정에서 같은 내용을 쓴다. */
export function ConsentDetails() {
  return (
    <details className="consent-details">
      <summary>
        {t('무엇을 보내나요?')}
        <ChevronDown aria-hidden="true" />
      </summary>
      <dl>
        {facts.map(({ title, text }) => (
          <div key={title}>
            <dt>{t(title)}</dt>
            <dd>{t(text)}</dd>
          </div>
        ))}
      </dl>
    </details>
  )
}

export function ConsentSwitch({ share, onChange }: { share: boolean; onChange: (share: boolean) => void }) {
  return (
    <SwitchRow
      label={t('오류와 사용 기록 보내기')}
      description={t('문제를 찾아 고치는 데만 씁니다. 설정에서 언제든 끌 수 있습니다.')}
      checked={share}
      onChange={onChange}
    />
  )
}
