import { partitionName } from '../core/diskPlan'
import type { PlannedPartition } from '../core/diskPlan'
import { formatGb } from '../core/format'
import { vars } from './controls'

const fateLabel = { erase: '삭제', keep: '유지', new: '새로 설치' }

interface DiskStripProps {
  partitions: PlannedPartition[]
  label: string
  /** 새 영역이 채워진 정도(0~1). 생략하면 가득 찬 상태로 그린다. */
  fill?: number
  /** 삭제 영역이 지워진 정도(0~1) */
  wipe?: number
  size?: 'md' | 'lg'
}

/** 파티션을 실제 비율로 보여 주는 막대. 빨강 빗금은 삭제, 보라는 새 Windows를 뜻한다. */
export function DiskStrip({ partitions, label, fill = 1, wipe = 0, size = 'md' }: DiskStripProps) {
  return (
    <ul className="disk" data-size={size} aria-label={label}>
      {partitions.map((p, i) => (
        <li
          key={p.id}
          className="disk-cell"
          data-fate={p.fate}
          data-small={p.sizeGb < 5 || undefined}
          title={`${partitionName(p)}, ${formatGb(p.sizeGb)}`}
          style={vars({ flexGrow: p.sizeGb, '--i': i, '--fill': fill, '--wipe': wipe })}
        >
          <span className="disk-layer" aria-hidden="true" />
          <span className="disk-text">
            <span className="disk-name">{partitionName(p)}</span>
            <span className="disk-size num">
              {formatGb(p.sizeGb)} <span className="disk-fate">{fateLabel[p.fate]}</span>
            </span>
          </span>
        </li>
      ))}
    </ul>
  )
}
