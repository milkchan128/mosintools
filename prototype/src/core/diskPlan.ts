import type { Disk, EraseScope, Partition } from '../types'

export type Fate = 'erase' | 'keep' | 'new'

export interface PlannedPartition extends Partition {
  fate: Fate
}

export const diskSize = (disk: Disk) => disk.partitions.reduce((sum, p) => sum + p.sizeGb, 0)
export const hasWindows = (disk: Disk) => disk.partitions.some((p) => p.role === 'windows')

/** Windows가 없는 디스크는 파티션만 골라 지울 수 없으므로 항상 전체 삭제가 된다. */
export const effectiveScope = (disk: Disk, scope: EraseScope): EraseScope =>
  hasWindows(disk) ? scope : 'disk'

export function planErase(disk: Disk, scope: EraseScope): PlannedPartition[] {
  const actual = effectiveScope(disk, scope)
  return disk.partitions.map((p) => ({
    ...p,
    fate: actual === 'disk' || p.role === 'windows' ? 'erase' : 'keep',
  }))
}

/** 설치가 끝난 뒤의 파티션 구성. 새로 만들어진 영역은 'new'로 표시한다. */
export function planResult(disk: Disk, scope: EraseScope): PlannedPartition[] {
  if (effectiveScope(disk, scope) === 'windows') {
    return disk.partitions.map((p) =>
      p.role === 'windows'
        ? { ...p, label: '새 Windows', usedGb: 0, fate: 'new' }
        : { ...p, fate: 'keep' },
    )
  }
  const base = { fileSystem: 'NTFS', usedGb: 0, fate: 'new' as const }
  return [
    { ...base, id: 'new-efi', role: 'efi', label: 'EFI 시스템', fileSystem: 'FAT32', sizeGb: 0.1 },
    { ...base, id: 'new-win', role: 'windows', label: '새 Windows', letter: 'C:', sizeGb: diskSize(disk) - 0.8 },
    { ...base, id: 'new-rec', role: 'recovery', label: '복구', sizeGb: 0.7 },
  ]
}

export function eraseSummary(plan: PlannedPartition[]) {
  const erased = plan.filter((p) => p.fate === 'erase')
  return {
    erased,
    kept: plan.filter((p) => p.fate === 'keep'),
    erasedGb: erased.reduce((sum, p) => sum + p.sizeGb, 0),
    usedGb: erased.reduce((sum, p) => sum + p.usedGb, 0),
  }
}

export const partitionName = (p: Partition) => (p.letter ? `${p.letter} ${p.label}` : p.label)
