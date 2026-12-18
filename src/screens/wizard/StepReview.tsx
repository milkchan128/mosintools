import { Button, vars } from '../../components/controls'
import { DiskStrip } from '../../components/DiskStrip'
import { selectedApps, windowsName } from '../../core/buildTasks'
import { effectiveScope, eraseSummary, partitionName, planErase } from '../../core/diskPlan'
import { formatGb } from '../../core/format'
import { languageName } from '../../core/windowsImage'
import { disks } from '../../data/mock'
import { driverModes, prefLabels } from '../../data/prefs'
import { useSetup } from '../../state/SetupContext'
import type { PrefKey } from '../../types'
import type { StepProps } from './Wizard'

export function StepReview({ goTo }: StepProps) {
  const { config, updateConfig } = useSetup()
  const disk = disks.find((d) => d.id === config.diskId)!
  const scope = effectiveScope(disk, config.eraseScope)
  const plan = planErase(disk, scope)
  const { erased, usedGb } = eraseSummary(plan)
  const targets = erased.map(partitionName).join(', ')
  const prefs = (Object.keys(config.prefs) as PrefKey[]).filter((k) => config.prefs[k])
  const apps = selectedApps(config)

  const rows = [
    {
      step: 1,
      term: 'Windows',
      value: windowsName(config),
      detail: `${languageName(config.language)}, ${config.iso?.fileName}`,
    },
    {
      step: 2,
      term: '기본 설정',
      value:
        config.account === 'local' ? `로컬 계정 ${config.accountName.trim()}` : 'Microsoft 계정으로 로그인',
      detail: [`PC 이름 ${config.pcName.trim() || '자동'}`, ...prefs.map((k) => prefLabels[k])].join(', '),
    },
    {
      step: 3,
      term: '앱',
      value: apps.length ? `${apps.length}개` : '설치하지 않음',
      detail: apps.map((a) => a.name).join(', '),
    },
    {
      step: 4,
      term: '드라이버',
      value: driverModes.find((m) => m.id === config.driverMode)!.title,
      detail: '확인되지 않은 장치 2개는 따로 확인해야 합니다.',
    },
  ]

  return (
    <>
      <dl className="review">
        {rows.map((row, i) => (
          <div key={row.term} style={vars({ '--i': i })}>
            <dt>{row.term}</dt>
            <dd>
              {row.value}
              {row.detail && <span className="hint">{row.detail}</span>}
            </dd>
            <Button size="sm" variant="quiet" aria-label={`${row.term} 수정`} onClick={() => goTo(row.step)}>
              수정
            </Button>
          </div>
        ))}
      </dl>

      <section className="block erase-box" aria-labelledby="erase-title">
        <div className="erase-head">
          <h2 id="erase-title">
            디스크 {disk.index}: {disk.name}
          </h2>
          <Button size="sm" variant="quiet" aria-label="디스크 수정" onClick={() => goTo(5)}>
            수정
          </Button>
        </div>
        <DiskStrip partitions={plan} label="삭제할 파티션" size="lg" />
        <label className="ack">
          <input
            type="checkbox"
            className="check check-danger"
            name="acknowledged"
            checked={config.acknowledged}
            onChange={(e) => updateConfig({ acknowledged: e.target.checked })}
          />
          <span>
            <strong>{targets}</strong>의 자료 <span className="num">{formatGb(usedGb)}</span>가 삭제되고
            되돌릴 수 없다는 것을 확인했습니다.
          </span>
        </label>
        <p className="hint" id="start-hint" aria-live="polite">
          {config.acknowledged
            ? '재설치 시작을 누르면 설치 파일부터 준비합니다. 재부팅 전까지는 취소할 수 있습니다.'
            : '확인란을 선택하면 재설치를 시작할 수 있습니다.'}
        </p>
      </section>
    </>
  )
}
