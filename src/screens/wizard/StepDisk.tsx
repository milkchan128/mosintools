import { CircleAlert } from 'lucide-react'
import { t, tm, tx } from '../../i18n'
import { OptionRow, vars } from '../../components/controls'
import { DiskStrip } from '../../components/DiskStrip'
import {
  effectiveScope,
  eraseSummary,
  hasWindows,
  partitionName,
  planErase,
  selectedDisk,
} from '../../core/diskPlan'
import { formatGb } from '../../core/format'
import { validateDisk } from '../../core/validate'
import { useDevice } from '../../state/device'
import { useSetup } from '../../state/SetupContext'

export function StepDisk() {
  const { config, updateConfig } = useSetup()
  const { disks } = useDevice()
  const disk = selectedDisk(config)
  const error = validateDisk(config)
  if (!disk) {
    return (
      <p className="field-error block" role="alert">
        <CircleAlert aria-hidden="true" />
        {error}
      </p>
    )
  }
  const scope = effectiveScope(disk, config.eraseScope)
  const plan = planErase(disk, scope)
  const { erased, kept, usedGb } = eraseSummary(plan)
  const otherDisks = disks.filter((d) => d.id !== disk.id)

  return (
    <>
      <fieldset className="block">
        <legend>{t('설치할 디스크')}</legend>
        <div className="option-list option-pair">
          {disks.map((d) => (
            <OptionRow
              key={d.id}
              name="disk"
              checked={d.id === disk.id}
              onSelect={() => updateConfig({ diskId: d.id })}
              title={t('디스크 {index}: {name}', { index: d.index, name: d.name })}
              disabled={!!d.blocked}
              description={(d.blocked && tm(d.blocked)) ?? `${d.bus}, ${d.isCurrentSystem ? t('지금 Windows가 설치된 디스크') : t('지금 Windows가 없는 디스크')}`}
              aside={<span className="num">{formatGb(d.sizeGb)}</span>}
            />
          ))}
        </div>
        {error && (
          <p className="field-error" role="alert">
            <CircleAlert aria-hidden="true" />
            {error}
          </p>
        )}
      </fieldset>

      <fieldset className="block">
        <legend>{t('지울 범위')}</legend>
        <div className="option-list option-pair">
          <OptionRow
            name="scope"
            checked={scope === 'windows'}
            disabled={!hasWindows(disk)}
            onSelect={() => updateConfig({ eraseScope: 'windows' })}
            recommended={hasWindows(disk)}
            title={t('Windows가 있는 C:만 지우기')}
            description={
              hasWindows(disk)
                ? t('같은 디스크의 다른 드라이브는 그대로 둡니다.')
                : t('지금 쓰는 Windows가 이 디스크에 없어서 고를 수 없습니다.')
            }
          />
          <OptionRow
            name="scope"
            tone="danger"
            checked={scope === 'disk'}
            onSelect={() => updateConfig({ eraseScope: 'disk' })}
            title={t('디스크 전체 지우기')}
            description={t('디스크 {index}의 모든 드라이브와 자료를 지웁니다.', { index: disk.index })}
          />
        </div>
      </fieldset>

      <section className="block disk-result" aria-labelledby="disk-result-title">
        <h2 id="disk-result-title">{t('디스크 {index}에서 바뀌는 내용', { index: disk.index })}</h2>
        <DiskStrip key={disk.id} partitions={plan} label={t('디스크 {index} 파티션 구성', { index: disk.index })} size="lg" />
        <p className="erase-line" aria-live="polite">
          {tx('{targets}의 자료 {size}가 삭제됩니다.', { targets: <strong>{erased.map(partitionName).join(', ') || t('빈 디스크')}</strong>, size: <span className="num">{formatGb(usedGb)}</span> })}{' '}
          {kept.some((p) => p.role === 'data') ? t('삭제한 자료는 되돌릴 수 없습니다.') : t('이 디스크에 남는 자료는 없습니다.')}
        </p>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th scope="col">{t('파티션')}</th>
                <th scope="col">{t('형식')}</th>
                <th scope="col">{t('용량')}</th>
                <th scope="col">{t('사용 중')}</th>
                <th scope="col">{t('결과')}</th>
              </tr>
            </thead>
            <tbody>
              {plan.map((p, i) => (
                <tr key={p.id} data-fate={p.fate} style={vars({ '--i': i })}>
                  <th scope="row">{partitionName(p)}</th>
                  <td translate="no">{p.fileSystem}</td>
                  <td className="num">{formatGb(p.sizeGb)}</td>
                  <td className="num">{formatGb(p.usedGb)}</td>
                  <td>
                    <span className="fate swap-in" key={p.fate} data-fate={p.fate}>
                      {p.fate === 'erase' ? t('삭제') : t('유지')}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {otherDisks.length > 0 && (
          <p className="hint">
            {t('{disks}의 자료는 바뀌지 않습니다.', { disks: otherDisks.map((d) => t('디스크 {index} ({name})', { index: d.index, name: d.name })).join(', ') })}
          </p>
        )}
        {!disk.isCurrentSystem && (
          <p className="hint">
            {t('지금 Windows는 지워지지 않습니다. 켤 때 새 Windows가 먼저 시작되고, 기존 Windows는 원래 디스크에 남습니다.')}
          </p>
        )}
        {disk.isCurrentSystem && scope === 'disk' && (
          <p className="hint">{t('EFI 시스템 파티션은 부팅에 쓰이므로 남겨 두고 새 Windows가 다시 씁니다.')}</p>
        )}
        <p className="hint">
          {t('선택한 ISO가 지울 영역에 있으면 원본 파일도 함께 삭제됩니다. 계속 보관하려면 다른 디스크로 옮겨 두세요.')}
        </p>
      </section>
    </>
  )
}
