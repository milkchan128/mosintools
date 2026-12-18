import { useId, useRef, useState } from 'react'
import { CircleAlert, Disc3, Info } from 'lucide-react'
import { Button, OptionRow, SelectField } from '../../components/controls'
import { formatMb } from '../../core/format'
import { validateIso } from '../../core/validate'
import {
  chooseIso,
  chooseLanguage,
  imagesFor,
  isoLanguages,
  languageName,
  selectedImage,
} from '../../core/windowsImage'
import { pcInfo, sampleIso } from '../../data/mock'
import { IsoError, readIso } from '../../services/isoReader'
import { useSetup } from '../../state/SetupContext'
import type { StepProps } from './Wizard'

export function StepIso({ showErrors }: StepProps) {
  const { config, updateConfig, log } = useSetup()
  const [reading, setReading] = useState(false)
  const [readError, setReadError] = useState<string>()
  const input = useRef<HTMLInputElement>(null)
  const request = useRef(0)
  const messageId = useId()

  const { iso } = config
  const image = selectedImage(config)
  const error = readError ?? (iso || showErrors ? validateIso(config) : undefined)
  const languages = iso ? isoLanguages(iso) : []

  const open = async (file: File) => {
    const id = ++request.current
    setReading(true)
    setReadError(undefined)
    try {
      const info = await readIso(file, file.name)
      if (id !== request.current) return
      updateConfig(chooseIso(info))
      log('info', `${file.name}에서 설치할 수 있는 Windows ${info.images.length}개를 찾았습니다.`)
    } catch (cause) {
      if (id !== request.current) return
      const message =
        cause instanceof IsoError ? cause.message : '파일을 읽지 못했습니다. 파일을 다시 선택해 주세요.'
      updateConfig({ iso: null })
      setReadError(message)
      log('error', `${file.name}: ${message}`)
    }
    setReading(false)
  }

  const useSample = () => {
    request.current++
    setReading(false)
    setReadError(undefined)
    updateConfig(chooseIso(sampleIso))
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
          <input
            ref={input}
            type="file"
            accept=".iso"
            hidden
            aria-label="ISO 파일"
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (file) void open(file)
            }}
          />
          <Button
            variant={iso ? 'secondary' : 'primary'}
            disabled={reading}
            aria-invalid={!!error}
            aria-describedby={messageId}
            onClick={() => input.current?.click()}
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
        {!iso && (
          <div className="hint iso-sample">
            ISO 파일이 없어도 화면을 둘러볼 수 있습니다.
            <Button size="sm" variant="quiet" onClick={useSample}>
              예시 ISO 사용
            </Button>
          </div>
        )}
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
          </fieldset>

          <p
            className="note iso-license"
            data-tone={image.editionId === pcInfo.license ? undefined : 'strong'}
          >
            <Info aria-hidden="true" />
            {image.editionId === pcInfo.license
              ? '이 PC의 디지털 라이선스와 같은 에디션입니다. 설치 후 인터넷에 연결되면 정품 인증을 시도합니다.'
              : `이 PC의 라이선스는 Home입니다. ${image.name}에 맞는 제품 키가 따로 필요합니다.`}
          </p>
        </>
      )}
    </>
  )
}
