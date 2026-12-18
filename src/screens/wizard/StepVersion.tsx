import { Info } from 'lucide-react'
import { OptionRow, Segmented, SelectField } from '../../components/controls'
import { formatMb } from '../../core/format'
import { editions, languages, pcInfo, releases } from '../../data/mock'
import { useSetup } from '../../state/SetupContext'

export function StepVersion() {
  const { config, updateConfig } = useSetup()
  const sameLicense = config.edition === pcInfo.license
  const chosen = editions.find((e) => e.value === config.edition)!.label
  return (
    <>
      <fieldset className="block">
        <legend>버전</legend>
        <div className="option-list">
          {releases.map((r) => (
            <OptionRow
              key={r.id}
              name="release"
              checked={config.release === r.id}
              onSelect={() => updateConfig({ release: r.id })}
              title={`${r.name} ${r.version}`}
              description={
                <>
                  {r.summary}
                  {r.warning && <span className="warn-text"> {r.warning}</span>}
                </>
              }
              aside={<span className="num">{formatMb(r.sizeMb)}</span>}
            />
          ))}
        </div>
      </fieldset>

      <div className="split">
        <div className="field">
          <span className="field-label">에디션</span>
          <Segmented
            label="에디션"
            value={config.edition}
            options={editions}
            onChange={(edition) => updateConfig({ edition })}
          />
        </div>
        <SelectField
          label="표시 언어"
          value={config.language}
          options={languages}
          onChange={(language) => updateConfig({ language })}
        />
      </div>

      <p className="note" key={String(sameLicense)} data-tone={sameLicense ? undefined : 'strong'}>
        <Info aria-hidden="true" />
        {sameLicense
          ? '이 PC의 디지털 라이선스와 같은 에디션입니다. 설치 후 인터넷에 연결되면 정품 인증을 시도합니다.'
          : `이 PC의 라이선스는 Home입니다. ${chosen} 에디션을 쓰려면 별도의 제품 키가 필요합니다.`}
      </p>
    </>
  )
}
