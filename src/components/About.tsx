import { useEffect, useState } from 'react'
import { t } from '../i18n'
import { api, errorText } from '../services/api'
import type { LinkPage } from '../services/api'
import { appVersion } from '../services/updater'
import { useUi } from '../state/UiContext'

export function useVersion() {
  const [version, setVersion] = useState('')
  useEffect(() => void appVersion().then(setVersion), [])
  return version
}

const links: { page: LinkPage; label: string }[] = [
  { page: 'home', label: 'GitHub' },
  { page: 'releases', label: '변경 내역' },
  { page: 'issues', label: '문제 신고' },
]

/** 버전, 커밋, GitHub 링크. 왼쪽 메뉴 아래와 설정에서 함께 쓴다. */
export function About() {
  const { notify } = useUi()
  const version = useVersion()
  const open = (page: LinkPage) =>
    void api.openLink(page).catch((error: unknown) => notify(t('브라우저를 열지 못했습니다. {reason}', { reason: errorText(error) })))
  return (
    <>
      <dl className="about-facts num">
        <div>
          <dt>{t('버전')}</dt>
          <dd translate="no">{version}</dd>
        </div>
        {__COMMIT__ && (
          <div>
            <dt>{t('커밋')}</dt>
            <dd>
              <button type="button" className="about-link" title={t('GitHub에서 이 커밋 보기')} onClick={() => open(`commit/${__COMMIT__}`)}>
                <code translate="no">{__COMMIT__}</code>
              </button>
            </dd>
          </div>
        )}
      </dl>
      <div className="about-links">
        {links.map(({ page, label }) => (
          <button key={page} type="button" className="about-link" title={t('브라우저에서 열기')} onClick={() => open(page)}>
            {t(label)}
          </button>
        ))}
      </div>
    </>
  )
}
