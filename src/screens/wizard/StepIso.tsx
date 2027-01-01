import { useEffect, useId, useState } from 'react'
import { open as chooseFile } from '@tauri-apps/plugin-dialog'
import { CircleAlert, Disc3, Download, Folder } from 'lucide-react'
import { langTag, t, useLang } from '../../i18n'
import { Button, OptionRow, SelectField, vars } from '../../components/controls'
import { formatLeft, formatMb } from '../../core/format'
import { editionName } from '../../core/license'
import { validateIso } from '../../core/validate'
import { locales } from '../../data/prefs'
import { chooseLanguage, imagesFor, isoLanguages, languageName, selectedImage } from '../../core/windowsImage'
import { api, errorText } from '../../services/api'
import { useDevice } from '../../state/device'
import { cancelIsoDownload, downloadIso, openIso, useIsoDownload } from '../../state/isoDownload'
import { useSetup } from '../../state/SetupContext'
import type { WindowsVersion } from '../../types'
import type { StepProps } from './Wizard'

const MB = 1024 ** 2

const versions: { id: WindowsVersion; title: string; description: string; size: string }[] = [
  { id: '11', title: 'Windows 11', description: 'Microsoft가 배포하는 최신 버전', size: '약 8GB' },
  { id: '10', title: 'Windows 10', description: '마지막 버전(22H2). 2025년 10월에 일반 지원이 끝났습니다.', size: '약 5GB' },
]

/** 다운로드 주소를 찾고, 받고, 확인하는 동안 보여 준다. */
function DownloadStatus() {
  const download = useIsoDownload()
  if (download.step === 'idle') return null
  const moving = download.step === 'download' || download.step === 'verify'
  const ratio = moving && download.total ? download.done / download.total : 0
  const titles = {
    find: t('Microsoft에서 다운로드 주소를 받는 중…'),
    download: t('Windows를 받는 중…'),
    verify: t('받은 파일이 원본과 같은지 확인하는 중…'),
    reading: t('ISO를 읽는 중…'),
    cancelling: t('취소하는 중…'),
  }
  const facts = moving
    ? [
        `${formatMb(download.done / MB)} / ${formatMb(download.total / MB)}`,
        ...(download.step === 'download' && download.speed > 0
          ? [t('초당 {size}', { size: formatMb(download.speed / MB) }), formatLeft((download.total - download.done) / download.speed)]
          : []),
      ].join(', ')
    : t('잠시만 기다려 주세요.')
  return (
    <div className="iso-file iso-download reveal">
      <Download aria-hidden="true" className="iso-arrow" />
      <div className="iso-text">
        <p className="iso-name" role="status">
          {titles[download.step]}
        </p>
        <p className="hint num">{facts}</p>
      </div>
      {moving && <span className="iso-percent num">{Math.floor(ratio * 100)}%</span>}
      {download.step !== 'reading' && (
        <Button disabled={download.step === 'cancelling'} onClick={cancelIsoDownload}>
          {t('취소')}
        </Button>
      )}
      <div
        className="iso-bar"
        data-waiting={!moving || undefined}
        role="progressbar"
        aria-label={t('Windows 다운로드 진행률')}
        aria-valuenow={moving ? Math.floor(ratio * 100) : undefined}
      >
        <span style={vars({ '--ratio': ratio })} />
      </div>
    </div>
  )
}

export function StepIso({ showErrors }: StepProps) {
  const setup = useSetup()
  const { config, updateConfig, log } = setup
  const { pc } = useDevice()
  const download = useIsoDownload()
  const [version, setVersion] = useState<WindowsVersion>('11')
  const lang = useLang()
  const [chosenLanguage, setChosenLanguage] = useState('')
  const isoLanguage = chosenLanguage || langTag(lang)
  const [folder, setFolder] = useState('')
  const messageId = useId()

  useEffect(() => {
    api
      .downloadsFolder()
      .then((path) => setFolder((current) => current || path))
      .catch((cause: unknown) => log('warn', t('다운로드 폴더를 찾지 못했습니다. {reason}', { reason: errorText(cause) })))
  }, [log])

  const { iso } = config
  const image = selectedImage(config)
  const busy = download.step !== 'idle'
  const error =
    (download.step === 'idle' ? download.error : undefined) ?? (iso || showErrors ? validateIso(config) : undefined)
  const languages = iso ? isoLanguages(iso) : []

  const chooseIsoFile = async () => {
    const path = await chooseFile({ filters: [{ name: t('Windows 설치 ISO'), extensions: ['iso'] }] })
    if (path) await openIso(path, setup)
  }

  const chooseFolder = async () => {
    const path = await chooseFile({ directory: true, defaultPath: folder || undefined })
    if (path) setFolder(path)
  }

  return (
    <>
      {busy ? (
        <section className="block" aria-label={t('Windows 다운로드')}>
          <DownloadStatus />
        </section>
      ) : iso ? (
        <section className="block" aria-label={t('선택한 Windows')}>
          <div className="iso-file" data-selected="">
            <Disc3 aria-hidden="true" />
            <div className="iso-text">
              <p className="iso-name">{iso.fileName}</p>
              <p className="hint num">
                {image && t('{size}, {arch}, 빌드 {build}', { size: formatMb(iso.sizeMb), arch: image.arch, build: image.build })}
              </p>
            </div>
            <Button aria-invalid={!!error} aria-describedby={messageId} onClick={() => updateConfig({ iso: null })}>
              {t('다른 Windows 선택')}
            </Button>
          </div>
        </section>
      ) : (
        <>
          <fieldset className="block">
            <legend>{t('버전')}</legend>
            <div className="option-list option-pair">
              {versions.map((item) => (
                <OptionRow
                  key={item.id}
                  name="windows-version"
                  checked={version === item.id}
                  onSelect={() => setVersion(item.id)}
                  recommended={item.id === '11'}
                  title={item.title}
                  description={t(item.description)}
                  aside={<span className="num">{t(item.size)}</span>}
                />
              ))}
            </div>
          </fieldset>
          <section className="block iso-language">
            <SelectField
              label={t('Windows 언어')}
              value={isoLanguage}
              options={locales.map(({ value }) => ({ value, label: languageName(value.slice(0, 2)) }))}
              onChange={setChosenLanguage}
            />
          </section>
          <div className="setting-row iso-folder">
            <Folder aria-hidden="true" />
            <span className="switch-text">
              <span className="switch-label">{t('저장 위치')}</span>
              <span className="hint" translate="no">
                {folder || t('폴더를 선택해 주세요.')}
              </span>
            </span>
            <Button size="sm" variant="quiet" onClick={() => void chooseFolder()}>
              {t('변경')}
            </Button>
          </div>
          <div className="iso-actions">
            <Button
              variant="primary"
              disabled={!folder}
              aria-invalid={!!error}
              aria-describedby={messageId}
              onClick={() => void downloadIso(version, isoLanguage, folder, setup)}
            >
              <Download aria-hidden="true" className="icon-drop" />
              {t('Windows {version} 다운로드', { version })}
            </Button>
            <Button variant="quiet" onClick={() => void chooseIsoFile()}>
              {t('가지고 있는 ISO 파일 사용')}
            </Button>
          </div>
        </>
      )}

      <div id={messageId} className="iso-message" aria-live="polite">
        {!busy && error && (
          <p className="field-error">
            <CircleAlert aria-hidden="true" />
            {error}
          </p>
        )}
      </div>

      {!busy && iso && image && (
        <>
          {iso.modified && (
            <section className="block iso-modified" aria-label={t('수정된 ISO')} role="status">
              <p className="note" data-tone="strong">
                <CircleAlert aria-hidden="true" />
                {t('Microsoft 원본이 아닌 수정된 ISO입니다. 기본 앱 제외, Edge 설치 막기처럼 문제가 생길 수 있는 설정은 쓸 수 없습니다.')}
              </p>
              <p className="hint">
                {t('ISO에 들어 있는 자동 설치 설정은 적용되지 않습니다. 빠진 기능이 있으면 앱이나 드라이버가 설치되지 않을 수 있으니, 재설치하는 동안 랜선을 연결해 두세요.')}
              </p>
            </section>
          )}
          <section className="block iso-language" aria-label={t('언어')}>
            {languages.length > 1 ? (
              <SelectField
                label={t('언어')}
                value={config.language}
                options={languages.map((value) => ({ value, label: languageName(value) }))}
                onChange={(language) => updateConfig(chooseLanguage(iso, language, image.editionId))}
              />
            ) : (
              <div className="field">
                <span className="field-label">{t('언어')}</span>
                <span>{languageName(config.language)}</span>
                <span className="hint">{t('이 ISO에는 한 가지 언어만 들어 있습니다.')}</span>
              </div>
            )}
          </section>

          <fieldset className="block">
            <legend>{t('에디션')}</legend>
            <div className="option-list option-pair">
              {imagesFor(iso, config.language).map((item) => (
                <OptionRow
                  key={item.index}
                  name="edition"
                  checked={item.index === image.index}
                  onSelect={() => updateConfig({ imageIndex: item.index })}
                  title={item.name}
                  description={item.sizeMb ? t('설치 후 약 {size} 사용', { size: formatMb(item.sizeMb) }) : undefined}
                />
              ))}
            </div>
            {pc.license && image.editionId !== pc.license && (
              <p className="note edition-note" data-tone="strong" role="status">
                <CircleAlert aria-hidden="true" />
                {t('지금 Windows({edition})와 에디션이 달라 재설치한 뒤 정품 인증이 풀릴 수 있습니다.', { edition: editionName(pc.license) })}
              </p>
            )}
          </fieldset>
        </>
      )}
    </>
  )
}
