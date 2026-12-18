import { apps, drivers, releases } from '../data/mock'
import type { AppItem, DriverItem, DriverMode, SetupConfig, TaskSpec } from '../types'
import { formatMb } from './format'

const driverPrepareDetail: Record<DriverMode, string> = {
  auto: '이 PC의 장치에 맞는 드라이버를 받습니다.',
  backup: '지금 쓰는 드라이버를 복사해 둡니다.',
  'windows-update': '설치 후 Windows Update에서 받도록 설정합니다.',
  none: '드라이버 설치를 선택하지 않아 장치 목록만 확인합니다.',
}

/** MosinTools가 직접 설치할 드라이버. Windows Update에 맡기면 여기서는 설치하지 않는다. */
export function selectedDrivers(config: SetupConfig): DriverItem[] {
  if (config.driverMode === 'none' || config.driverMode === 'windows-update') return []
  if (!config.networkFirst) return drivers
  return [...drivers].sort((a, b) => Number(!!b.network) - Number(!!a.network))
}

export const selectedApps = (config: SetupConfig): AppItem[] =>
  apps.filter((a) => config.appIds.includes(a.id))

export function windowsName(config: SetupConfig): string {
  const release = releases.find((r) => r.id === config.release)!
  const edition = { home: 'Home', pro: 'Pro', education: 'Education' }[config.edition]
  return `${release.name} ${edition} ${release.version}`
}

export function prepareTasks(config: SetupConfig): TaskSpec[] {
  const release = releases.find((r) => r.id === config.release)!
  return [
    { id: 'verify', group: 'prepare', title: '설치 파일 확인', detail: `${windowsName(config)} 원본 정보를 확인합니다.`, duration: 1800 },
    { id: 'download', group: 'prepare', title: '설치 파일 다운로드', detail: 'Windows 설치 파일을 받습니다.', duration: 6500, sizeMb: release.sizeMb, failure: 'download' },
    { id: 'drivers', group: 'prepare', title: '드라이버 준비', detail: driverPrepareDetail[config.driverMode], duration: 2800 },
    { id: 'environment', group: 'prepare', title: '설치 환경 준비', detail: '재부팅 후 사용할 WinPE를 구성합니다.', duration: 2600 },
    { id: 'reboot', group: 'prepare', title: '재부팅 준비', detail: '다음에 켜질 때 WinPE가 한 번 실행되도록 설정합니다.', duration: 1400 },
  ]
}

export const winpeTasks: TaskSpec[] = [
  { id: 'format', group: 'winpe', title: '디스크 포맷', detail: '선택한 영역을 지웁니다.', duration: 3200 },
  { id: 'copy', group: 'winpe', title: 'Windows 설치', detail: 'Windows 파일을 복사합니다.', duration: 7000 },
  { id: 'boot', group: 'winpe', title: '부팅 설정', detail: '새 Windows로 시작하도록 설정합니다.', duration: 1800 },
]

export function appTask(app: AppItem, canFail = false): TaskSpec {
  return {
    id: `app-${app.id}`,
    group: 'app',
    title: app.name,
    detail: `${app.version} 버전, ${formatMb(app.sizeMb)}`,
    duration: 1100 + app.sizeMb * 4,
    sizeMb: app.sizeMb,
    failure: canFail ? 'app' : undefined,
  }
}

export function driverTask(driver: DriverItem): TaskSpec {
  return {
    id: `driver-${driver.id}`,
    group: 'driver',
    title: driver.name,
    detail: `${driver.device}, ${formatMb(driver.sizeMb)}`,
    duration: 1200 + driver.sizeMb * 3,
    sizeMb: driver.sizeMb,
    needsReboot: driver.needsReboot,
    failure: driver.id === 'audio' ? 'driver' : undefined,
  }
}

/** 네트워크가 먼저 잡혀야 앱을 받을 수 있으므로 드라이버를 앞에 둔다. */
export function setupTasks(config: SetupConfig): TaskSpec[] {
  const chosen = selectedApps(config)
  const failing = Math.min(1, chosen.length - 1)
  return [
    ...selectedDrivers(config).map(driverTask),
    ...chosen.map((app, index) => appTask(app, index === failing)),
  ]
}
