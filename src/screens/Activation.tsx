import { useCallback, useEffect, useState } from 'react'
import type { SubmitEvent } from 'react'
import { BadgeCheck, CircleAlert, ExternalLink, RotateCw } from 'lucide-react'
import { t, tx } from '../i18n'
import { Button, Dialog, TextField } from '../components/controls'
import { channelName, editionName, firmwareEdition, formatKey, licenseTitle } from '../core/license'
import { summarize } from '../core/taskQueue'
import { validateProductKey } from '../core/validate'
import { api, errorCode, errorText } from '../services/api'
import type { LicenseStatus } from '../services/api'
import { useDevice } from '../state/device'
import { useSetup, useTasks } from '../state/SetupContext'
import { useUi } from '../state/UiContext'

/** 지금 인증하는 키가 어느 쪽인지. 메인보드 키는 끝자리만 알고 있다. */
type Source = 'firmware' | 'typed'

export function Activation() {
  const { pc } = useDevice()
  const { log, queues } = useSetup()
  const { notify } = useUi()
  const tasks = [...useTasks(queues.prepare), ...useTasks(queues.setup), ...useTasks(queues.manage)]
  const working = !!summarize(tasks).current
  const [status, setStatus] = useState<LicenseStatus>()
  const [readError, setReadError] = useState('')
  const [reading, setReading] = useState(true)
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState<Source>()
  const [asking, setAsking] = useState<Source>()
  const [error, setError] = useState<{ source: Source; text: string }>()

  const read = useCallback(async () => {
    setReading(true)
    try {
      setStatus(await api.licenseStatus())
      setReadError('')
    } catch (cause) {
      setReadError(errorText(cause))
    }
    setReading(false)
  }, [])
  useEffect(() => void read(), [read])

  const activated = status?.status === 1
  const boardEdition = status ? firmwareEdition(status.firmwareEdition) : ''
  const mismatch = !!boardEdition && !!pc.license && boardEdition !== pc.license

  const activate = async (source: Source) => {
    setAsking(undefined)
    setBusy(source)
    setError(undefined)
    try {
      await api.activateWindows(source === 'typed' ? key : null)
      setKey('')
      log('info', t('Windows 정품 인증을 마쳤습니다.'))
      notify(t('Windows 정품 인증을 마쳤습니다.'))
    } catch (cause) {
      const code = errorCode(cause)
      const text = `${errorText(cause)}${code ? t(' 오류 코드: {code}', { code }) : ''}`
      setError({ source, text })
      log('error', t('정품 인증하지 못했습니다. {text}', { text }))
    }
    setBusy(undefined)
    void read()
  }

  // 이미 인증된 PC에서는 키를 바꾸면 지금 인증이 풀릴 수 있어 먼저 묻는다.
  const request = (source: Source) => (activated ? setAsking(source) : void activate(source))

  const submit = (event: SubmitEvent) => {
    event.preventDefault()
    const invalid = key ? validateProductKey(key) : t('제품 키를 입력해 주세요.')
    if (invalid) setError({ source: 'typed', text: invalid })
    else request('typed')
  }

  const openSettings = () =>
    api.openActivationSettings().catch((cause: unknown) => notify(t('설정을 열지 못했습니다. {reason}', { reason: errorText(cause) })))

  const label = (source: Source, text: string) => (
    <>
      {busy === source && <RotateCw aria-hidden="true" className="icon-spin" />}
      {busy === source ? t('인증하는 중…') : text}
    </>
  )
  const locked = !!busy || working || !status

  return (
    <div className="page activation">
      <header className="page-head">
        <h1>{t('정품 인증')}</h1>
        <p>{t('이 PC의 Windows 인증 상태를 확인하고, 가지고 있는 제품 키로 인증합니다.')}</p>
      </header>

      <section className="license" data-state={status && (activated ? 'done' : 'needed')} aria-label={t('인증 상태')}>
        <span className="license-mark" key={status?.status ?? 'none'}>
          {!status && !readError ? (
            <RotateCw aria-hidden="true" className="icon-spin" />
          ) : activated ? (
            <BadgeCheck aria-hidden="true" />
          ) : (
            <CircleAlert aria-hidden="true" />
          )}
        </span>
        <div className="license-text">
          <h2 role="status">
            {status ? licenseTitle(status) : readError ? t('인증 상태를 확인하지 못했습니다') : t('인증 상태를 확인하는 중…')}
          </h2>
          <p className="hint">{readError || pc.windows}</p>
        </div>
        <Button size="sm" variant="quiet" onClick={() => void read()} disabled={reading || !!busy}>
          <RotateCw aria-hidden="true" className={reading ? 'icon-spin' : 'icon-spin-hover'} />
          {t('다시 확인')}
        </Button>
        {status && (
          <dl className="license-facts">
            <div>
              <dt>{t('에디션')}</dt>
              <dd>{editionName(pc.license)}</dd>
            </div>
            <div>
              <dt>{t('라이선스 종류')}</dt>
              <dd>{channelName(status.channel)}</dd>
            </div>
            <div>
              <dt>{t('제품 키 끝자리')}</dt>
              <dd className="num">{status.keyEnd || t('없음')}</dd>
            </div>
            {status.minutesLeft > 0 && (
              <div>
                <dt>{t('남은 기간')}</dt>
                <dd className="num">{t('{n}일', { n: Math.ceil(status.minutesLeft / 1440) })}</dd>
              </div>
            )}
          </dl>
        )}
      </section>

      {working && (
        <p className="hint manage-notice" role="status">
          {t('진행 중인 설치 작업이 끝나면 인증할 수 있습니다.')}
        </p>
      )}

      {status && (
        <section className="block">
          <h2>{t('메인보드에 저장된 제품 키')}</h2>
          {status.firmwareKeyEnd ? (
            <div className="setting-row license-row">
              <span className="switch-text">
                <span className="switch-label">
                  {tx('끝자리 {key}', { key: <span className="num">{status.firmwareKeyEnd}</span> })}
                  {boardEdition && t(', Windows {edition}용', { edition: editionName(boardEdition) })}
                </span>
                <span className="hint">
                  {status.firmwareKeyEnd === status.keyEnd && activated
                    ? t('지금 이 키로 인증되어 있습니다.')
                    : mismatch
                      ? t('지금 Windows는 {now}라서 이 키로 인증할 수 없습니다. 이 키를 쓰려면 {edition}로 재설치해야 합니다.', { now: editionName(pc.license), edition: editionName(boardEdition) })
                      : t('PC를 살 때 함께 받은 정품 키입니다.')}
                </span>
              </span>
              {!(status.firmwareKeyEnd === status.keyEnd && activated) && (
                <Button
                  variant={activated ? 'secondary' : 'primary'}
                  disabled={locked || mismatch}
                  onClick={() => request('firmware')}
                >
                  {label('firmware', t('이 키로 인증'))}
                </Button>
              )}
            </div>
          ) : (
            <p className="hint">{t('저장된 키가 없습니다. 직접 조립했거나 Windows 없이 산 PC에는 보통 없습니다.')}</p>
          )}
          {error?.source === 'firmware' && (
            <p className="field-error" role="alert">
              <CircleAlert aria-hidden="true" />
              {error.text}
            </p>
          )}
        </section>
      )}

      <section className="block">
        <h2>{t('제품 키 입력')}</h2>
        <form className="license-form" onSubmit={submit}>
          <TextField
            label={t('가지고 있는 정품 키')}
            name="product-key"
            value={key}
            placeholder="XXXXX-XXXXX-XXXXX-XXXXX-XXXXX"
            hint={t('키는 Windows에만 등록하고 MosinTools에는 저장하지 않습니다.')}
            error={error?.source === 'typed' ? error.text : undefined}
            disabled={!!busy}
            onChange={(e) => {
              const { value, selectionStart } = e.target
              // 중간을 고치는 동안에는 커서가 튀지 않게 그대로 둔다.
              setKey(selectionStart === value.length ? formatKey(value) : value.toUpperCase())
              setError(undefined)
            }}
          />
          <Button
            type="submit"
            variant={activated || (status?.firmwareKeyEnd && !mismatch) ? 'secondary' : 'primary'}
            disabled={locked}
          >
            {label('typed', t('인증'))}
          </Button>
        </form>
      </section>

      <section className="block">
        <h2>{t('키가 없거나 인증되지 않을 때')}</h2>
        <div className="setting-row license-row">
          <span className="switch-text">
            <span className="hint">
              {t('예전에 인증했던 PC라면 같은 에디션으로 재설치하고 인터넷에 연결했을 때 보통 자동으로 인증됩니다. 부품을 바꿨거나 라이선스를 새로 사야 한다면 Windows 설정에서 진행해 주세요.')}
            </span>
          </span>
          <Button onClick={() => void openSettings()}>
            <ExternalLink aria-hidden="true" />
            {t('Windows 인증 설정')}
          </Button>
        </div>
      </section>

      <Dialog
        open={!!asking}
        title={t('이미 정품 인증된 PC입니다')}
        confirmLabel={t('키 바꾸기')}
        cancelLabel={t('그대로 두기')}
        onClose={() => setAsking(undefined)}
        onConfirm={() => asking && void activate(asking)}
      >
        <p>{t('제품 키를 바꾸면 지금 쓰는 키가 지워집니다. 새 키로 인증하지 못하면 정품 인증이 풀릴 수 있습니다.')}</p>
        <p className="hint">{t('지금 쓰는 키를 따로 보관하고 있는지 먼저 확인해 주세요.')}</p>
      </Dialog>
    </div>
  )
}
