import { useState } from 'react'
import { save as chooseFile } from '@tauri-apps/plugin-dialog'
import { Download } from 'lucide-react'
import { t } from '../../i18n'
import { Button } from '../../components/controls'
import { asksForKey, buildUnattend } from '../../core/unattend'
import { validateSettings } from '../../core/validate'
import { api, errorText } from '../../services/api'
import { useSetup } from '../../state/SetupContext'
import { useUi } from '../../state/UiContext'

const FILE_NAME = 'autounattend.xml'

/** 지금 설정으로 만든 무인 설치 응답 파일을 보여 주고 저장한다. */
export function UnattendFile() {
  const { config, log } = useSetup()
  const { notify } = useUi()
  const [open, setOpen] = useState(false)
  const error = validateSettings(config)
  const hasPassword = config.unattended && config.account === 'local' && !!config.password

  const save = async () => {
    try {
      const path = await chooseFile({ defaultPath: FILE_NAME, filters: [{ name: t('응답 파일'), extensions: ['xml'] }] })
      if (!path) return
      await api.saveUnattend(path, buildUnattend(config))
      log('info', t('{path}에 무인 설치 파일을 저장했습니다.', { path }))
      notify(t('{FILE_NAME} 파일을 저장했습니다.', { FILE_NAME }))
    } catch (error) {
      log('error', t('무인 설치 파일을 저장하지 못했습니다. {reason}', { reason: errorText(error) }))
      notify(t('파일을 저장하지 못했습니다. 다른 폴더를 선택해 주세요.'))
    }
  }

  return (
    <section className="block">
      <h2>{t('무인 설치 파일')}</h2>
      <p className="block-lead">
        {t('위 설정을 담은 파일입니다. MosinTools로 재설치할 때는 자동으로 적용되며, Windows 설치 USB의 맨 위 폴더에 넣으면 USB로 설치할 때도 똑같이 적용됩니다.')}
      </p>
      <ul className="unattend-notes">
        <li>{t('디스크를 지우는 명령은 넣지 않습니다. USB로 설치할 때 디스크는 직접 골라야 합니다.')}</li>
        {asksForKey(config) && <li>{t('이 에디션은 USB로 설치할 때 제품 키를 직접 입력해야 합니다.')}</li>}
        {hasPassword && (
          <li>
            <strong>{t('비밀번호가 암호화되지 않은 채 들어갑니다.')}</strong>{' '}
            {t('파일을 다른 사람과 공유하지 말고, 설치가 끝나면 지우세요.')}
          </li>
        )}
      </ul>
      <div className="unattend-actions">
        <Button onClick={() => void save()} disabled={!!error} aria-describedby="unattend-error">
          <Download aria-hidden="true" />
          {t('파일 저장')}
        </Button>
        <Button variant="quiet" aria-expanded={open && !error} disabled={!!error} onClick={() => setOpen(!open)}>
          {open ? t('내용 닫기') : t('내용 보기')}
        </Button>
      </div>
      <p className="hint" id="unattend-error" aria-live="polite">
        {error && t('먼저 위 설정을 확인해 주세요. {error}', { error })}
      </p>
      {open && !error && (
        <pre className="unattend-code" tabIndex={0} aria-label={t('{FILE_NAME} 내용', { FILE_NAME })}>
          {buildUnattend({ ...config, password: config.password && t('(숨김)') })}
        </pre>
      )}
    </section>
  )
}
