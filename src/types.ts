export type PartitionRole = 'efi' | 'windows' | 'data' | 'recovery'

export interface Partition {
  id: string
  role: PartitionRole
  label: string
  letter?: string
  fileSystem: string
  sizeGb: number
  usedGb: number
}

export interface Disk {
  id: string
  index: number
  name: string
  bus: string
  isCurrentSystem: boolean
  partitions: Partition[]
}

export type EraseScope = 'windows' | 'disk'

export interface PcInfo {
  deviceName: string
  windows: string
  build: string
  /** Windows 이미지의 EDITIONID와 같은 값 */
  license: string
  arch: WindowsArch
  processor: string
  memory: string
  graphics: string
  firmware: string
}

export type WindowsArch = 'x86' | 'x64' | 'ARM64'

/** 설치 ISO의 install.wim(esd)에 든 Windows 하나 */
export interface WindowsImage {
  index: number
  name: string
  editionId: string
  languages: string[]
  build: string
  arch: WindowsArch
  /** 설치했을 때 차지하는 용량 */
  sizeMb: number
}

export interface IsoInfo {
  fileName: string
  sizeMb: number
  images: WindowsImage[]
}

export type AppCategory = 'browser' | 'chat' | 'media' | 'work' | 'dev' | 'tool'

export interface AppItem {
  id: string
  name: string
  summary: string
  category: AppCategory
  sizeMb: number
  version: string
  /** 현재 PC에 설치된 버전. 없으면 설치되지 않은 앱이다. */
  installed?: string
}

export interface DriverItem {
  id: string
  name: string
  device: string
  sizeMb: number
  version: string
  installed: string
  network?: boolean
  needsReboot?: boolean
}

export interface UnknownDevice {
  id: string
  name: string
  hardwareId: string
  hint: string
}

export type DriverMode = 'auto' | 'backup' | 'windows-update' | 'none'

export type PrefKey =
  | 'showExtensions'
  | 'showHidden'
  | 'taskbarLeft'
  | 'darkMode'
  | 'disableAds'
  | 'minimalDiagnostics'
  | 'neverSleep'

export interface SetupConfig {
  iso: IsoInfo | null
  imageIndex: number
  language: string
  account: 'local' | 'microsoft'
  accountName: string
  pcName: string
  prefs: Record<PrefKey, boolean>
  appIds: string[]
  driverMode: DriverMode
  networkFirst: boolean
  diskId: string
  eraseScope: EraseScope
  acknowledged: boolean
}

export type TaskStatus = 'waiting' | 'running' | 'done' | 'failed'
export type TaskGroup = 'prepare' | 'winpe' | 'app' | 'driver'
export type FailureKey = 'copy' | 'app' | 'driver'

export interface TaskError {
  reason: string
  action: string
  code: string
}

export interface TaskSpec {
  id: string
  group: TaskGroup
  title: string
  detail: string
  /** 목업에서 걸리는 시간(ms). 전체 진행률의 가중치로도 쓴다. */
  duration: number
  sizeMb?: number
  needsReboot?: boolean
  /** 프로토타입 패널에서 켠 오류 시나리오와 연결된다. */
  failure?: FailureKey
}

export interface Task extends TaskSpec {
  status: TaskStatus
  progress: number
  attempts: number
  error?: TaskError
}

export type Phase = 'configure' | 'prepare' | 'winpe' | 'setup'
export type LogLevel = 'info' | 'warn' | 'error'

export interface LogEntry {
  id: number
  at: Date
  level: LogLevel
  message: string
}

export type ThemeChoice = 'system' | 'light' | 'dark'
