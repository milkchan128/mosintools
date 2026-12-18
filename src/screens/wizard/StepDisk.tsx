import { OptionRow, vars } from '../../components/controls'
import { DiskStrip } from '../../components/DiskStrip'
import {
  diskSize,
  effectiveScope,
  eraseSummary,
  hasWindows,
  partitionName,
  planErase,
} from '../../core/diskPlan'
import { formatGb } from '../../core/format'
import { disks } from '../../data/mock'
import { useSetup } from '../../state/SetupContext'

export function StepDisk() {
  const { config, updateConfig } = useSetup()
  const disk = disks.find((d) => d.id === config.diskId)!
  const scope = effectiveScope(disk, config.eraseScope)
  const plan = planErase(disk, scope)
  const { erased, kept, usedGb } = eraseSummary(plan)
  const otherDisks = disks.filter((d) => d.id !== disk.id)

  return (
    <>
      <fieldset className="block">
        <legend>설치할 디스크</legend>
        <div className="option-list option-pair">
          {disks.map((d) => (
            <OptionRow
              key={d.id}
              name="disk"
              checked={d.id === disk.id}
              onSelect={() => updateConfig({ diskId: d.id })}
              title={`디스크 ${d.index}: ${d.name}`}
              description={`${d.bus}, ${d.isCurrentSystem ? '지금 Windows가 설치된 디스크' : '자료 보관용 디스크'}`}
              aside={<span className="num">{formatGb(diskSize(d))}</span>}
            />
          ))}
        </div>
      </fieldset>

      <fieldset className="block">
        <legend>지울 범위</legend>
        <div className="option-list option-pair">
          <OptionRow
            name="scope"
            checked={scope === 'windows'}
            disabled={!hasWindows(disk)}
            onSelect={() => updateConfig({ eraseScope: 'windows' })}
            title="Windows가 있는 C:만 지우기"
            description={
              hasWindows(disk)
                ? '같은 디스크의 다른 드라이브는 그대로 둡니다.'
                : '이 디스크에는 Windows가 없어서 고를 수 없습니다.'
            }
          />
          <OptionRow
            name="scope"
            tone="danger"
            checked={scope === 'disk'}
            onSelect={() => updateConfig({ eraseScope: 'disk' })}
            title="디스크 전체 지우기"
            description={`디스크 ${disk.index}의 모든 드라이브와 자료를 지웁니다.`}
          />
        </div>
      </fieldset>

      <section className="block disk-result" aria-labelledby="disk-result-title">
        <h2 id="disk-result-title">디스크 {disk.index}에서 바뀌는 내용</h2>
        <DiskStrip key={disk.id} partitions={plan} label={`디스크 ${disk.index} 파티션 구성`} size="lg" />
        <p className="erase-line" aria-live="polite">
          <strong>{erased.map(partitionName).join(', ')}</strong>의 자료{' '}
          <span className="num">{formatGb(usedGb)}</span>가 삭제됩니다.{' '}
          {kept.length ? '삭제한 자료는 되돌릴 수 없습니다.' : '이 디스크에 남는 자료는 없습니다.'}
        </p>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th scope="col">파티션</th>
                <th scope="col">형식</th>
                <th scope="col">용량</th>
                <th scope="col">사용 중</th>
                <th scope="col">결과</th>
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
                      {p.fate === 'erase' ? '삭제' : '유지'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="hint">
          {otherDisks.map((d) => `디스크 ${d.index} (${d.name})`).join(', ')}에는 아무 변화가 없습니다.
        </p>
        <p className="hint">
          선택한 ISO가 지울 영역에 있으면 원본 파일도 함께 삭제됩니다. 계속 보관하려면 다른 디스크로 옮겨 두세요.
        </p>
      </section>
    </>
  )
}
