import { apps } from '../data/catalog'
import type { AppItem, DriverMode, SetupConfig, TaskSpec } from '../types'
import { t } from '../i18n'
import type { Lang } from '../i18n'
import { selectedImage } from './windowsImage'

const driverPrepareDetail: Record<DriverMode, string> = {
  auto: '지금 쓰는 드라이버를 복사해 둡니다.',
  backup: '지금 쓰는 드라이버를 복사해 둡니다.',
  'windows-update': '디스크를 읽는 데 필요한 드라이버만 복사합니다.',
  none: '디스크를 읽는 데 필요한 드라이버만 복사합니다.',
}

export const keepsDrivers = (mode: DriverMode) => mode === 'auto' || mode === 'backup'

export const selectedApps = (config: Pick<SetupConfig, 'appIds'>): AppItem[] =>
  apps.filter((a) => config.appIds.includes(a.id))

export function windowsName(config: SetupConfig): string {
  const image = selectedImage(config)
  return image ? t('{name} (빌드 {build})', { name: image.name, build: image.build }) : t('Windows 선택 전')
}

const task = (kind: TaskSpec['kind'], target: string, rest: Omit<TaskSpec, 'id' | 'group' | 'kind' | 'target'>) => ({
  id: `${kind}-${target}`,
  group: kind,
  kind,
  target,
  ...rest,
})

export const prepareTasks = (config: SetupConfig): TaskSpec[] => [
  task('prepare', 'verify', { title: 'PC와 ISO 확인', detail: '설치할 수 있는 상태인지 확인합니다.', weight: 5 }),
  task('prepare', 'copy-iso', { title: '설치 파일 복사', detail: 'C: 끝에 임시 공간을 만들고 설치 파일을 복사한 뒤 원본과 비교합니다.', weight: 55 }),
  task('prepare', 'drivers', { title: '드라이버 준비', detail: driverPrepareDetail[config.driverMode], weight: 10 }),
  task('prepare', 'environment', { title: '설치 환경 준비', detail: '재부팅 후 사용할 WinPE와 무인 설치 파일을 구성합니다.', weight: 28 }),
  task('prepare', 'reboot', { title: '재부팅 준비', detail: 'WinPE로 켜는 부팅 항목을 만듭니다. 지금 재부팅을 누르기 전에는 쓰이지 않습니다.', weight: 2 }),
]

/** 재부팅한 뒤 crates/pe가 하는 일 */
export const laterSteps = [
  { id: 'format', title: '디스크 포맷', detail: '선택한 영역을 지웁니다.' },
  { id: 'copy', title: 'Windows 설치', detail: 'Windows 파일과 드라이버를 넣습니다.' },
  { id: 'boot', title: '부팅 설정', detail: '새 Windows로 시작하도록 설정합니다.' },
]

export const appTask = (app: AppItem): TaskSpec =>
  task('app', app.id, { title: app.name, detail: app.summary, weight: 10 })

export const driverTask = (update: { id: string; title: string; model: string }): TaskSpec =>
  task('driver', update.id, { title: update.title, detail: update.model, weight: 10 })

/** 재설치하기 전에 정해 새 Windows로 넘기는 설정. language는 앱의 언어다. */
export type ResumeConfig = Pick<SetupConfig, 'appIds' | 'driverMode'> & {
  /** 첫 로그인 때 바꾼 화면 설정이 있어 탐색기를 다시 열어야 하는지 */
  refreshDesktop: boolean
  language: Lang
}

/** 네트워크가 먼저 잡혀야 앱을 받을 수 있으므로 가져온 드라이버, 인터넷 확인, 내려받기 순서로 둔다. */
export function setupTasks(config: Omit<ResumeConfig, 'language'>): TaskSpec[] {
  const { driverMode, refreshDesktop } = config
  const apps = selectedApps(config)
  const updates = driverMode === 'auto' || driverMode === 'windows-update'
  const driver = (target: string, title: string, detail: string, weight: number): TaskSpec => ({
    ...task('finish', target, { title, detail, weight }),
    group: 'driver',
  })
  return [
    task('finish', refreshDesktop ? 'desktop-refresh' : 'desktop', { title: '바탕 화면 준비', detail: '작업 표시줄과 바탕 화면이 열렸는지 확인하고 화면 설정을 적용합니다.', weight: 2 }),
    task('finish', 'cleanup', { title: '설치 뒷정리', detail: '임시 공간을 지우고 C: 크기와 드라이브 문자를 원래대로 되돌립니다.', weight: 3 }),
    ...(keepsDrivers(driverMode)
      ? [driver('driver-restore', '가져온 드라이버 확인', '이전 Windows에서 가져온 드라이버를 장치에 연결합니다.', 3)]
      : []),
    ...(updates || apps.length
      ? [task('finish', 'network', { title: '인터넷 연결 확인', detail: '드라이버와 앱을 받을 수 있는지 확인합니다.', weight: 2 })]
      : []),
    ...(updates
      ? [driver('driver-update', 'Windows Update 드라이버', '빠지거나 오래된 드라이버를 찾아 설치합니다.', 15)]
      : []),
    ...apps.map(appTask),
  ]
}
