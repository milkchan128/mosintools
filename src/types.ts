export type PartitionRole = 'efi' | 'windows' | 'data' | 'recovery'

export interface Partition {
  id: string
  role: PartitionRole
  label: string
  letter?: string
  fileSystem: string
  sizeGb: number
  usedGb: number
  /** 지금 PC를 켤 때 쓰는 파티션인지 */
  inUseForBoot?: boolean
}

export interface Disk {
  id: string
  index: number
  name: string
  bus: string
  sizeGb: number
  isCurrentSystem: boolean
  partitions: Partition[]
  /** 설치할 수 없는 디스크라면 그 이유 */
  blocked?: string
}

export type Scope = 'windows' | 'disk'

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
  uefi: boolean
  secureBoot: boolean
}

export type WindowsVersion = '10' | '11'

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
  path: string
  fileName: string
  sizeMb: number
  images: WindowsImage[]
  /** tiny11처럼 Microsoft 원본이 아닌 ISO. 일부 세부 설정을 쓰지 않는다. */
  modified: boolean
}

export type AppCategory = 'browser' | 'ai' | 'chat' | 'work' | 'media' | 'dev' | 'game' | 'custom' | 'tool'

export interface AppItem {
  /** winget 패키지 ID, Microsoft Store ID(XP…), github.rs에 등록한 ID 가운데 하나 */
  id: string
  name: string
  summary: string
  category: AppCategory
}

export interface DriverItem {
  id: string
  name: string
  kind: string
  provider: string
  version: string
}

export interface UnknownDevice {
  id: string
  name: string
  hardwareId: string
  /** 장치 관리자의 오류 코드 */
  problem: number
}

export type DriverMode = 'auto' | 'backup' | 'windows-update' | 'none'

export type PrefKey =
  | 'showExtensions'
  | 'showHidden'
  | 'openThisPc'
  | 'darkMode'
  | 'classicMenu'
  | 'taskbarLeft'
  | 'hideSearch'
  | 'hideTaskView'
  | 'disableWidgets'
  | 'taskbarEndTask'
  | 'disableAds'
  | 'minimalDiagnostics'
  | 'disableSuggestions'
  | 'disableWebSearch'
  | 'disableActivity'
  | 'disableLocation'
  | 'disableRecall'
  | 'bypassRequirements'
  | 'allowOffline'
  | 'preventEncryption'
  | 'disableOneDrive'
  | 'noAutoReboot'
  | 'longPaths'
  | 'blockEdge'
  | 'disableUac'
  | 'noMouseAcceleration'
  | 'noStickyKeys'
  | 'neverSleep'
  | 'screenAlwaysOn'
  | 'noFastStartup'

export interface SetupConfig {
  iso: IsoInfo | null
  imageIndex: number
  language: string
  /** 켜면 계정, 지역, 개인정보 화면을 건너뛴다. */
  unattended: boolean
  account: 'local' | 'microsoft'
  accountName: string
  password: string
  passwordConfirm: string
  autoLogon: boolean
  pcName: string
  productKey: string
  timeZone: string
  region: string
  keyboard: string
  koreanKeyboard: string
  prefs: Record<PrefKey, boolean>
  removeApps: string[]
  appIds: string[]
  driverMode: DriverMode
  diskId: string
  eraseScope: Scope
  acknowledged: boolean
}

export type TaskStatus = 'waiting' | 'running' | 'done' | 'failed'
export type TaskGroup = 'prepare' | 'finish' | 'app' | 'driver'

export interface TaskError {
  reason: string
  action: string
  code: string
}

export interface TaskSpec {
  id: string
  /** 화면에서 묶어 보여 줄 종류 */
  group: TaskGroup
  /** Rust의 run_task에 넘기는 값 */
  kind: TaskGroup
  target: string
  title: string
  detail: string
  /** 전체 진행률에서 차지하는 비중 */
  weight: number
}

export interface Task extends TaskSpec {
  status: TaskStatus
  progress: number
  attempts: number
  needsReboot?: boolean
  error?: TaskError
}

export type Phase = 'configure' | 'prepare' | 'setup'
export type LogLevel = 'info' | 'warn' | 'error'

export interface LogEntry {
  id: number
  at: Date
  level: LogLevel
  message: string
}

export type ThemeChoice = 'system' | 'light' | 'dark'
