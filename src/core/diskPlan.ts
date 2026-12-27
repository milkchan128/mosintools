import { t } from '../i18n'
import { getDevice } from '../state/device'
import type { Disk, Partition, Scope, SetupConfig } from '../types'

export type Fate = 'erase' | 'keep' | 'new'

export interface PlannedPartition extends Partition {
  fate: Fate
}

/** 고른 디스크. 아직 고르지 않았으면 지금 Windows가 있는 디스크다. */
export function selectedDisk(config: Pick<SetupConfig, 'diskId'>): Disk | undefined {
  const { disks } = getDevice()
  return disks.find((d) => d.id === config.diskId) ?? disks.find((d) => d.isCurrentSystem) ?? disks[0]
}

export const hasWindows = (disk: Disk) => disk.partitions.some((p) => p.role === 'windows')

/** 지금 Windows가 없는 디스크는 파티션만 골라 지울 수 없으므로 항상 전체 삭제가 된다. */
export const effectiveScope = (disk: Disk, scope: Scope): Scope => (hasWindows(disk) ? scope : 'disk')

/** 지금 부팅에 쓰는 EFI 파티션은 디스크를 전부 지울 때도 남겨서 다시 쓴다. */
export function planErase(disk: Disk, scope: Scope): PlannedPartition[] {
  const all = effectiveScope(disk, scope) === 'disk'
  return disk.partitions.map((p) => ({
    ...p,
    fate: p.role === 'windows' || (all && !p.inUseForBoot) ? 'erase' : 'keep',
  }))
}

/** C:만 새로 설치한 뒤의 모습 */
export const planReplaceWindows = (disk: Disk): PlannedPartition[] =>
  disk.partitions.map((p) =>
    p.role === 'windows' ? { ...p, label: t('새 Windows'), fate: 'new' } : { ...p, fate: 'keep' },
  )

export function eraseSummary(plan: PlannedPartition[]) {
  const erased = plan.filter((p) => p.fate === 'erase')
  return {
    erased,
    kept: plan.filter((p) => p.fate === 'keep'),
    erasedGb: erased.reduce((sum, p) => sum + p.sizeGb, 0),
    usedGb: erased.reduce((sum, p) => sum + p.usedGb, 0),
  }
}

const roleNames = { windows: 'Windows', efi: 'EFI 시스템', recovery: '복구', data: '이름 없음' }

/** 사용자가 붙인 이름은 번역하지 않는다. */
export function partitionName(p: Partition) {
  const name = p.label || t(roleNames[p.role])
  return p.letter ? `${p.letter} ${name}` : name
}
