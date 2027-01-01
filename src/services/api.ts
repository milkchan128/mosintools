import { Channel, invoke } from '@tauri-apps/api/core'
import { InstallError } from '../core/taskQueue'
import { tm } from '../i18n'
import type { Lang } from '../i18n'
import type { TaskRunner } from '../core/taskQueue'
import type { Scope, WindowsVersion } from '../types'

/** src-tauri의 명령과 주고받는 값. 이름은 Rust 구조체와 같다. */
export interface RawPc {
  deviceName: string
  windows: string
  build: string
  license: string
  arch: 'x86' | 'x64' | 'ARM64'
  processor: string
  memory: string
  graphics: string
  uefi: boolean
  secureBoot: boolean
}

export interface RawPartition {
  guid: string
  kind: 'efi' | 'reserved' | 'recovery' | 'dynamic' | ''
  letter: string
  label: string
  fileSystem: string
  size: number
  used: number
  isBoot: boolean
  isSystem: boolean
}

export interface RawDisk {
  guid: string
  number: number
  name: string
  bus: string
  media: string
  size: number
  partitions: RawPartition[]
  blocked: string | null
}

export interface RawDrivers {
  drivers: { id: string; name: string; kind: string; provider: string; version: string }[]
  unknown: { id: string; name: string; hardwareId: string; problem: number }[]
}

export interface RawDriverUpdate {
  id: string
  title: string
  model: string
  date: string
}

export interface PackageState {
  installed: string
  available: string | null
}

export interface PrepareRequest {
  /** WinPE 화면에 쓸 앱의 언어 */
  language: Lang
  isoPath: string
  imageIndex: number
  windowsName: string
  diskId: string
  scope: Scope
  keepDrivers: boolean
  layeredDriver: number | null
  unattendXml: string
  resume: unknown
}

export interface WifiNetwork {
  /** SSID 바이트를 16진수로 적은 값 */
  id: string
  name: string
  signal: number
  security: 'open' | 'owe' | 'wep' | 'wpa' | 'wpa2' | 'wpa3' | 'enterprise'
  connected: boolean
}

export interface WifiList {
  adapter: boolean
  /** 위치 권한이 없어 Windows가 목록을 주지 않는 상태 */
  denied: boolean
  radioOff: boolean
  networks: WifiNetwork[]
}

export interface WifiRequest {
  id: string | null
  name: string
  security: WifiNetwork['security'] | null
  password: string
}

export interface LicenseStatus {
  /** Windows의 LicenseStatus. 1이면 인증된 상태다. */
  status: number
  channel: string
  keyEnd: string
  /** 기간이 정해진 라이선스에만 있다. */
  minutesLeft: number
  /** 메인보드에 저장된 키의 끝 다섯 자리 */
  firmwareKeyEnd: string
  firmwareEdition: string
}

export interface IsoProgress {
  step: 'find' | 'download' | 'verify'
  /** 바이트 */
  done: number
  total: number
}

export interface SavedLog {
  at: string
  level: 'info' | 'warn' | 'error'
  message: string
}

/** 동의한 사용자에게서만 모으는 기록. 동의했는지는 Rust(telemetry.rs)가 확인하고 개인정보도 거기서 가린다. */
export interface TrackEvent {
  kind: 'start' | 'screen' | 'task' | 'log' | 'error' | 'crash'
  level?: 'info' | 'warn' | 'error'
  name?: string
  code?: string
  message?: string
  data?: Record<string, string | number | boolean>
}

/** 브라우저에서 열 수 있는 GitHub 페이지. 주소는 Rust(desktop.rs)에서만 정한다. */
export type LinkPage = 'home' | 'releases' | 'issues' | `commit/${string}`

export const api = {
  pc: () => invoke<RawPc>('get_pc'),
  disks: () => invoke<RawDisk[]>('get_disks'),
  drivers: () => invoke<RawDrivers>('get_drivers'),
  packages: (ids: string[]) => invoke<Record<string, PackageState>>('get_packages', { ids }),
  driverUpdates: () => invoke<RawDriverUpdate[]>('search_driver_updates'),
  isoSize: (path: string) => invoke<number>('iso_size', { path }),
  readIso: async (path: string, start: number, length: number) =>
    new Uint8Array(await invoke<ArrayBuffer>('read_iso', { path, start, length })),
  downloadsFolder: () => invoke<string>('downloads_folder'),
  /** Microsoft에서 ISO를 받아 저장한 경로를 돌려준다. */
  downloadIso: (version: WindowsVersion, language: string, folder: string, report: (progress: IsoProgress) => void) => {
    const onProgress = new Channel<IsoProgress>()
    onProgress.onmessage = report
    return invoke<string>('download_iso', { version, language, folder, onProgress })
  },
  cancelIsoDownload: () => invoke<void>('cancel_iso_download'),
  saveUnattend: (path: string, content: string) => invoke<void>('save_unattend', { path, content }),
  saveSettings: (path: string, content: string) => invoke<void>('save_settings', { path, content }),
  readSettings: (path: string) => invoke<string>('read_settings', { path }),
  startPrepare: (request: PrepareRequest) => invoke<void>('start_prepare', { request }),
  hasLeftover: () => invoke<boolean>('has_leftover'),
  cancelPrepare: () => invoke<void>('cancel_prepare'),
  rebootToInstall: () => invoke<void>('reboot_to_install'),
  restartPc: () => invoke<void>('restart_pc'),
  loadResume: () => invoke<{ windowsName?: string; config?: unknown } | null>('load_resume'),
  finishResume: () => invoke<void>('finish_resume'),
  ensureDesktop: () => invoke<void>('ensure_desktop'),
  isOnline: () => invoke<boolean>('is_online'),
  wifiList: () => invoke<WifiList>('wifi_list'),
  wifiConnect: (request: WifiRequest) => invoke<void>('wifi_connect', { request }),
  wifiAllowLocation: () => invoke<void>('wifi_allow_location'),
  openNetworkSettings: () => invoke<void>('open_network_settings'),
  openLocationSettings: () => invoke<void>('open_location_settings'),
  licenseStatus: () => invoke<LicenseStatus>('license_status'),
  /** 키가 null이면 메인보드에 저장된 키를 쓴다. */
  activateWindows: (key: string | null) => invoke<void>('activate_windows', { key }),
  openActivationSettings: () => invoke<void>('open_activation_settings'),
  openLink: (page: LinkPage) => invoke<void>('open_link', { page }),
  appendLog: (entry: SavedLog) => invoke<void>('append_log', { entry }),
  readLogs: () => invoke<SavedLog[]>('read_logs'),
  clearLogs: () => invoke<void>('clear_logs'),
  /** 오류·사용 기록을 보내도 되는지. 아직 묻지 않았으면 null이다. */
  getConsent: () => invoke<boolean | null>('get_consent'),
  setConsent: (share: boolean) => invoke<void>('set_consent', { share }),
  track: (event: TrackEvent) => invoke<void>('track', { event }),
}

const isTaskError = (e: unknown): e is { reason: string; action: string; code: string } =>
  typeof e === 'object' && e !== null && 'reason' in e && 'code' in e

/** 명령이 실패한 이유를 화면에 보여 줄 문장으로 바꾼다. */
export function errorText(error: unknown): string {
  if (isTaskError(error)) return `${tm(error.reason)} ${tm(error.action)}`.trim()
  return error instanceof Error ? error.message : tm(String(error))
}

export const errorCode = (error: unknown) => (isTaskError(error) ? error.code : '')

/** 작업 하나를 Rust에 맡긴다. 재부팅해야 적용되는 작업이면 true를 돌려준다. */
export const runTask: TaskRunner = async (task, onProgress) => {
  const channel = new Channel<number>()
  channel.onmessage = onProgress
  try {
    return await invoke<boolean>('run_task', { kind: task.kind, id: task.target, onProgress: channel })
  } catch (error) {
    if (isTaskError(error)) throw new InstallError(error)
    throw error
  }
}
