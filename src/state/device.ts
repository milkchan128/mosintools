import { useSyncExternalStore } from 'react'
import { apps } from '../data/catalog'
import { api, errorText } from '../services/api'
import type { PackageState, RawDisk, RawDriverUpdate, RawPc } from '../services/api'
import type { Disk, DriverItem, Partition, PcInfo, UnknownDevice } from '../types'

/** 읽는 중이면 undefined, 읽지 못했으면 error에 이유가 있다. */
interface Loaded<T> {
  data?: T
  error?: string
}

interface DeviceState {
  pc: PcInfo
  disks: Disk[]
  drivers: Loaded<DriverItem[]>
  unknown: UnknownDevice[]
  packages: Loaded<Record<string, PackageState>>
  driverUpdates: Loaded<RawDriverUpdate[]>
}

const GB = 1024 ** 3

let state: DeviceState = {
  pc: {
    deviceName: '',
    windows: '',
    build: '',
    license: '',
    arch: 'x64',
    processor: '',
    memory: '',
    graphics: '',
    firmware: '',
    uefi: true,
  },
  disks: [],
  drivers: {},
  unknown: [],
  packages: {},
  driverUpdates: {},
}
const listeners = new Set<() => void>()

/** 이 PC를 읽은 값. React 밖에서도 읽을 수 있게 모듈에 둔다. */
export const getDevice = () => state

export function setDevice(patch: Partial<DeviceState>) {
  state = { ...state, ...patch }
  listeners.forEach((listener) => listener())
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export const useDevice = () => useSyncExternalStore(subscribe, getDevice)

export const toPc = ({ uefi, secureBoot, ...pc }: RawPc): PcInfo => ({
  ...pc,
  uefi,
  firmware: uefi ? `UEFI, 보안 부팅 ${secureBoot ? '켜짐' : '꺼짐'}` : '레거시(BIOS)',
})

export function toDisk(raw: RawDisk): Disk {
  const isCurrentSystem = raw.partitions.some((p) => p.isBoot)
  return {
    id: raw.guid || `disk-${raw.number}`,
    index: raw.number,
    name: raw.name,
    bus: [raw.bus, raw.media === 'Unspecified' ? '' : raw.media].filter(Boolean).join(' '),
    sizeGb: raw.size / GB,
    isCurrentSystem,
    blocked: raw.blocked ?? undefined,
    // 예약 파티션은 16MB뿐이고 자료가 없어서 보여 주지 않는다.
    partitions: raw.partitions
      .filter((p) => p.kind !== 'reserved')
      .map((p, i): Partition => {
        const role = p.isBoot ? 'windows' : p.kind === 'efi' ? 'efi' : p.kind === 'recovery' ? 'recovery' : 'data'
        const names = { windows: 'Windows', efi: 'EFI 시스템', recovery: '복구', data: '이름 없음' }
        return {
          id: p.guid || `${raw.number}-${i}`,
          role,
          label: (role === 'windows' || role === 'data' ? p.label : '') || names[role],
          letter: p.letter ? `${p.letter}:` : undefined,
          fileSystem: p.fileSystem === 'Unknown' ? '' : p.fileSystem,
          sizeGb: p.size / GB,
          usedGb: p.used / GB,
          inUseForBoot: p.isSystem,
        }
      }),
  }
}

export async function loadDisks() {
  setDevice({ disks: (await api.disks()).map(toDisk) })
}

/** 화면을 열기 전에 꼭 필요한 정보 */
export async function loadPc() {
  const [pc] = await Promise.all([api.pc(), loadDisks()])
  setDevice({ pc: toPc(pc) })
}

async function attempt<T>(work: Promise<T>): Promise<Loaded<T>> {
  try {
    return { data: await work }
  } catch (error) {
    return { error: errorText(error) }
  }
}

export async function loadDrivers() {
  const result = await attempt(api.drivers())
  setDevice({
    drivers: { data: result.data?.drivers, error: result.error },
    unknown: result.data?.unknown ?? [],
  })
}

export async function loadPackages() {
  setDevice({ packages: await attempt(api.packages(apps.map((a) => a.id))) })
}

export async function loadDriverUpdates() {
  setDevice({ driverUpdates: await attempt(api.driverUpdates()) })
}

/** 시간이 걸리는 정보. 화면을 먼저 보여 주고 나중에 채운다. */
export function loadDetails() {
  void loadDrivers()
  void loadPackages()
  void loadDriverUpdates()
}
