import { useId, useRef, useState } from 'react'
import { open as chooseFile } from '@tauri-apps/plugin-dialog'
import { CircleAlert, Disc3 } from 'lucide-react'
import { Button, OptionRow, SelectField } from '../../components/controls'
import { formatMb } from '../../core/format'
import { editionName } from '../../core/license'
import { validateIso } from '../../core/validate'
import {
  chooseIso,
  chooseLanguage,
  imagesFor,
  isoLanguages,
  languageName,
  selectedImage,
} from '../../core/windowsImage'
import { api } from '../../services/api'
import { IsoError, readIso } from '../../services/isoReader'
import { useDevice } from '../../state/device'
import { useSetup } from '../../state/SetupContext'
import type { StepProps } from './Wizard'

export function StepIso({ showErrors }: StepProps) {
  const { config, updateConfig, log } = useSetup()
  const { pc } = useDevice()
  const [reading, setReading] = useState(false)
  const [readError, setReadError] = useState<string>()
  const request = useRef(0)
  const messageId = useId()

  const { iso } = config
  const image = selectedImage(config)
  const error = readError ?? (iso || showErrors ? validateIso(config) : undefined)
  const languages = iso ? isoLanguages(iso) : []

  const choose = async () => {
    const path = await chooseFile({ filters: [{ name: 'Windows 설치 ISO', extensions: ['iso'] }] })
    if (path) await open(path)
  }

  const open = async (path: string) => {
    const id = ++request.current
    setReading(true)
    setReadError(undefined)
    try {
      const size = await api.isoSize(path)
      const info = await readIso({ size, read: (start, length) => api.readIso(path, start, length) }, path)
      if (id !== request.current) return
      updateConfig(chooseIso(info))
      log('info', `${info.fileName}에서 설치할 수 있는 Windows ${info.images.length}개를 찾았습니다.`)
    } catch (cause) {
      if (id !== request.current) return
      const message =
        cause instanceof IsoError ? cause.message : '파일을 읽지 못했습니다. 파일을 다시 선택해 주세요.'
      updateConfig({ iso: null })
      setReadError(message)
      log('error', `${path}: ${message}`)
    }
    setReading(false)
  }

  return (
    <>
      <section className="block" aria-label="ISO 파일">
        <div className="iso-file" data-selected={iso ? '' : undefined} aria-busy={reading}>
          <Disc3 aria-hidden="true" />
          <div className="iso-text" aria-live="polite">
            <p className="iso-name">
              {reading ? 'ISO를 읽고 있습니다' : (iso?.fileName ?? '선택한 ISO가 없습니다')}
            </p>
            <p className="hint num">
              {iso && image
                ? `${formatMb(iso.sizeMb)}, ${image.arch}, 빌드 ${image.build}`
                : 'Microsoft에서 받은 Windows 설치 ISO를 선택하세요.'}
            </p>
          </div>
          <Button
            variant={iso ? 'secondary' : 'primary'}
            disabled={reading}
            aria-invalid={!!error}
            aria-describedby={messageId}
            onClick={() => void choose()}
          >
            {iso ? '다른 ISO 선택' : 'ISO 파일 선택'}
          </Button>
        </div>
        <div id={messageId} className="iso-message" aria-live="polite">
          {error && (
            <p className="field-error">
              <CircleAlert aria-hidden="true" />
              {error}
            </p>
          )}
        </div>
      </section>

      {iso && image && (
        <>
          <section className="block iso-language" aria-label="언어">
            {languages.length > 1 ? (
              <SelectField
                label="언어"
                value={config.language}
                options={languages.map((value) => ({ value, label: languageName(value) }))}
                onChange={(language) => updateConfig(chooseLanguage(iso, language, image.editionId))}
              />
            ) : (
              <div className="field">
                <span className="field-label">언어</span>
                <span>{languageName(config.language)}</span>
                <span className="hint">이 ISO에는 한 가지 언어만 들어 있습니다.</span>
              </div>
            )}
          </section>

          <fieldset className="block">
            <legend>에디션</legend>
            <div className="option-list option-pair">
              {imagesFor(iso, config.language).map((item) => (
                <OptionRow
                  key={item.index}
                  name="edition"
                  checked={item.index === image.index}
                  onSelect={() => updateConfig({ imageIndex: item.index })}
                  title={item.name}
                  description={item.sizeMb ? `설치 후 약 ${formatMb(item.sizeMb)} 사용` : undefined}
                />
              ))}
            </div>
            {pc.license && image.editionId !== pc.license && (
              <p className="note edition-note" data-tone="strong" role="status">
                <CircleAlert aria-hidden="true" />
                지금 Windows({editionName(pc.license)})와 에디션이 달라 재설치한 뒤 정품 인증이 풀릴 수 있습니다.
              </p>
            )}
          </fieldset>
        </>
      )}
    </>
  )
}
