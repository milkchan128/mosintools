import type { Lang } from '../i18n'
import type { DriverMode, PrefKey, SetupConfig } from '../types'

/**
 * 명령을 실행하는 때
 * - pe: 설치 프로그램이 요구 사양을 검사하기 전
 * - machine: 새 Windows의 첫 구성 단계
 * - user: 같은 단계에서 기본 사용자 프로필에 적용. 이후 만드는 모든 계정이 물려받는다.
 * - logon: 첫 로그인 때. 프로필을 만든 뒤에야 바꿀 수 있는 값에만 쓴다.
 */
export type CommandStage = 'pe' | 'machine' | 'user' | 'logon'

export interface PrefCommand {
  stage: CommandStage
  run: string
}

export interface PrefItem {
  key: PrefKey
  label: string
  description: string
  /** Windows 11에만 있는 기능 */
  win11?: boolean
  /** 수정된 ISO에서는 이미 빠졌거나 다르게 바뀌어 있을 수 있어 쓰지 않는 설정 */
  originalOnly?: boolean
  commands: PrefCommand[]
}

/** 기본 사용자 프로필을 잠깐 불러올 레지스트리 위치 */
export const DEFAULT_USER_HIVE = 'HKU\\MosinDefault'

const roots: Record<CommandStage, string> = {
  pe: 'HKLM',
  machine: 'HKLM',
  user: DEFAULT_USER_HIVE,
  logon: 'HKCU',
}

function reg(stage: CommandStage, key: string, name: string, value: number | string): PrefCommand {
  const type = typeof value === 'number' ? 'REG_DWORD' : 'REG_SZ'
  return { stage, run: `reg.exe add "${roots[stage]}\\${key}" /v ${name} /t ${type} /d ${value} /f` }
}

const EXPLORER = 'Software\\Microsoft\\Windows\\CurrentVersion\\Explorer'
const ADVANCED = `${EXPLORER}\\Advanced`
const THEME = 'Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize'
const CONTENT = 'Software\\Microsoft\\Windows\\CurrentVersion\\ContentDeliveryManager'
const POLICY = 'SOFTWARE\\Policies\\Microsoft'
const CONTROL = 'SYSTEM\\CurrentControlSet\\Control'

const EDGE = '{56EB18F8-B008-4CBD-B6D2-8C97FE7E9062}'
const EDGE_32 = 'HKLM\\SOFTWARE\\WOW6432Node\\Microsoft'

/** 없는 항목을 지우다 실패해도 설치가 멈추지 않게 한다. */
const quiet = (command: string): PrefCommand => ({ stage: 'machine', run: `cmd.exe /c "${command} & exit 0"` })

/**
 * Edge의 제거 프로그램은 확인 창을 띄우고 기다려서 무인 설치가 멈춘다. 그래서 파일과 등록 정보를 직접 지운다.
 * 앱 화면에 쓰는 WebView2(EdgeWebView)와 그 업데이트 프로그램은 남겨야 한다.
 */
const blockEdge: PrefCommand[] = [
  reg('machine', 'SOFTWARE\\Microsoft\\EdgeUpdate', 'DoNotUpdateToEdgeWithChromium', 1),
  reg('machine', `${POLICY}\\EdgeUpdate`, `Install${EDGE}`, 0),
  {
    stage: 'machine',
    run: `powershell.exe -NoProfile -Command "Get-AppxProvisionedPackage -Online | Where-Object DisplayName -eq 'Microsoft.MicrosoftEdge.Stable' | Remove-AppxProvisionedPackage -Online"`,
  },
  quiet('rd /s /q "C:\\Program Files (x86)\\Microsoft\\Edge"'),
  quiet('del /f /q "C:\\Users\\Public\\Desktop\\Microsoft Edge.lnk" "C:\\ProgramData\\Microsoft\\Windows\\Start Menu\\Programs\\Microsoft Edge.lnk"'),
  quiet('sc.exe delete MicrosoftEdgeElevationService'),
  quiet('reg.exe delete HKLM\\SOFTWARE\\RegisteredApplications /v "Microsoft Edge" /f'),
  ...[
    `${EDGE_32}\\EdgeUpdate\\Clients\\${EDGE}`,
    `${EDGE_32}\\EdgeUpdate\\ClientState\\${EDGE}`,
    `${EDGE_32}\\Windows\\CurrentVersion\\Uninstall\\Microsoft Edge`,
    'HKLM\\SOFTWARE\\Clients\\StartMenuInternet\\Microsoft Edge',
    'HKLM\\SOFTWARE\\Microsoft\\Active Setup\\Installed Components\\{9459C573-B17A-45AE-9F64-1857B5D58CEE}',
    'HKLM\\SOFTWARE\\Classes\\MSEdgeHTM',
    'HKLM\\SOFTWARE\\Classes\\MSEdgePDF',
  ].map((key) => quiet(`reg.exe delete "${key}" /f`)),
]

export interface PrefGroup {
  title: string
  /** 바탕 화면 미리보기에서 바로 확인할 수 있는 설정 */
  visible?: boolean
  items: PrefItem[]
}

export const prefGroups: PrefGroup[] = [
  {
    title: '화면과 탐색기',
    visible: true,
    items: [
      {
        key: 'showExtensions',
        label: '파일 확장명 표시',
        description: '파일 이름 뒤에 .docx, .jpg 같은 형식을 보여 줍니다.',
        commands: [reg('user', ADVANCED, 'HideFileExt', 0)],
      },
      {
        key: 'showHidden',
        label: '숨김 파일 표시',
        description: '평소에 보이지 않는 설정 파일도 흐리게 보여 줍니다.',
        commands: [reg('user', ADVANCED, 'Hidden', 1)],
      },
      {
        key: 'openThisPc',
        label: '탐색기를 ‘내 PC’로 열기',
        description: '최근 파일 대신 드라이브 목록부터 보여 줍니다.',
        commands: [reg('user', ADVANCED, 'LaunchTo', 1)],
      },
      {
        key: 'darkMode',
        label: 'Windows 다크 모드',
        description: 'Windows와 기본 앱을 어둡게 표시합니다.',
        commands: [reg('logon', THEME, 'AppsUseLightTheme', 0), reg('logon', THEME, 'SystemUsesLightTheme', 0)],
      },
      {
        key: 'classicMenu',
        label: '예전 우클릭 메뉴',
        description: '‘추가 옵션 표시’를 누르지 않아도 모든 메뉴가 나옵니다.',
        win11: true,
        commands: [
          {
            stage: 'logon',
            run: 'reg.exe add "HKCU\\Software\\Classes\\CLSID\\{86ca1aa0-34aa-4e8b-a509-50c905bae2a2}\\InprocServer32" /ve /f',
          },
        ],
      },
    ],
  },
  {
    title: '작업 표시줄',
    visible: true,
    items: [
      {
        key: 'taskbarLeft',
        label: '작업 표시줄 왼쪽 정렬',
        description: '시작 단추를 화면 왼쪽 끝에 둡니다.',
        win11: true,
        commands: [reg('user', ADVANCED, 'TaskbarAl', 0)],
      },
      {
        key: 'hideSearch',
        label: '검색 상자 숨기기',
        description: '시작 메뉴를 열고 바로 입력하는 검색은 그대로 쓸 수 있습니다.',
        commands: [
          reg('logon', 'Software\\Microsoft\\Windows\\CurrentVersion\\Search', 'SearchboxTaskbarMode', 0),
        ],
      },
      {
        key: 'hideTaskView',
        label: '작업 보기 단추 숨기기',
        description: 'Windows 키와 Tab 키로는 계속 열 수 있습니다.',
        commands: [reg('user', ADVANCED, 'ShowTaskViewButton', 0)],
      },
      {
        key: 'disableWidgets',
        label: '위젯 끄기',
        description: '날씨와 뉴스가 나오는 위젯을 쓰지 않습니다.',
        originalOnly: true,
        win11: true,
        commands: [reg('machine', `${POLICY}\\Dsh`, 'AllowNewsAndInterests', 0)],
      },
      {
        key: 'taskbarEndTask',
        label: '우클릭으로 작업 끝내기',
        description: '응답 없는 앱을 작업 표시줄에서 바로 종료합니다.',
        win11: true,
        commands: [reg('user', `${ADVANCED}\\TaskbarDeveloperSettings`, 'TaskbarEndTask', 1)],
      },
    ],
  },
  {
    title: '개인정보와 광고',
    items: [
      {
        key: 'disableAds',
        label: '맞춤 광고 끄기',
        description: '앱이 광고 ID를 사용하지 못하게 합니다.',
        commands: [reg('machine', `${POLICY}\\Windows\\AdvertisingInfo`, 'DisabledByGroupPolicy', 1)],
      },
      {
        key: 'minimalDiagnostics',
        label: '진단 데이터 최소로 보내기',
        description: 'Microsoft에 필수 항목만 보냅니다.',
        originalOnly: true,
        commands: [reg('machine', `${POLICY}\\Windows\\DataCollection`, 'AllowTelemetry', 1)],
      },
      {
        key: 'disableSuggestions',
        label: '추천 앱과 팁 끄기',
        description: '추천 앱 자동 설치와 시작 메뉴, 설정의 추천을 줄입니다.',
        commands: [
          'SilentInstalledAppsEnabled',
          'SystemPaneSuggestionsEnabled',
          'SoftLandingEnabled',
          'SubscribedContent-338389Enabled',
          'SubscribedContent-338393Enabled',
        ].map((name) => reg('user', CONTENT, name, 0)),
      },
      {
        key: 'disableWebSearch',
        label: '시작 메뉴 웹 검색 끄기',
        description: '시작 메뉴에서 내 PC의 앱과 파일만 찾습니다.',
        commands: [
          reg('user', 'Software\\Policies\\Microsoft\\Windows\\Explorer', 'DisableSearchBoxSuggestions', 1),
        ],
      },
      {
        key: 'disableActivity',
        label: '활동 기록 끄기',
        description: '사용한 앱과 파일의 기록을 모으거나 보내지 않습니다.',
        commands: [
          reg('machine', `${POLICY}\\Windows\\System`, 'EnableActivityFeed', 0),
          reg('machine', `${POLICY}\\Windows\\System`, 'PublishUserActivities', 0),
        ],
      },
      {
        key: 'disableLocation',
        label: '위치 서비스 끄기',
        description: '지도와 날씨 앱이 현재 위치를 알 수 없습니다.',
        commands: [reg('machine', `${POLICY}\\Windows\\LocationAndSensors`, 'DisableLocation', 1)],
      },
      {
        key: 'disableRecall',
        label: 'Recall 끄기',
        description: '화면을 주기적으로 저장하는 기능을 쓰지 않습니다.',
        originalOnly: true,
        win11: true,
        commands: [
          reg('machine', `${POLICY}\\Windows\\WindowsAI`, 'AllowRecallEnablement', 0),
          reg('machine', `${POLICY}\\Windows\\WindowsAI`, 'DisableAIDataAnalysis', 1),
        ],
      },
    ],
  },
  {
    title: '설치와 시스템',
    items: [
      {
        key: 'bypassRequirements',
        label: 'Windows 11 요구 사양 검사 건너뛰기',
        description: 'TPM 2.0, 보안 부팅, 4GB 메모리 조건에 맞지 않는 PC에도 설치합니다.',
        win11: true,
        commands: ['BypassTPMCheck', 'BypassSecureBootCheck', 'BypassRAMCheck'].map((name) =>
          reg('pe', 'SYSTEM\\Setup\\LabConfig', name, 1),
        ),
      },
      {
        key: 'allowOffline',
        label: '인터넷 없이 설치 허용',
        description: '네트워크에 연결하지 않아도 처음 설정을 끝낼 수 있습니다.',
        win11: true,
        commands: [reg('machine', 'SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\OOBE', 'BypassNRO', 1)],
      },
      {
        key: 'preventEncryption',
        label: 'BitLocker 자동 암호화 막기',
        description: '드라이브가 저절로 암호화되지 않습니다. 노트북을 잃어버리면 자료가 노출될 수 있습니다.',
        commands: [reg('machine', `${CONTROL}\\BitLocker`, 'PreventDeviceEncryption', 1)],
      },
      {
        key: 'disableOneDrive',
        label: 'OneDrive 자동 설치 안 함',
        description: '필요하면 나중에 직접 설치할 수 있습니다.',
        originalOnly: true,
        commands: [
          {
            stage: 'user',
            // 값이 없는 Windows에서도 오류로 끝나지 않게 한다.
            run: `cmd.exe /c "reg.exe delete "${DEFAULT_USER_HIVE}\\Software\\Microsoft\\Windows\\CurrentVersion\\Run" /v OneDriveSetup /f & exit 0"`,
          },
        ],
      },
      {
        key: 'noAutoReboot',
        label: '사용 중 업데이트 재부팅 막기',
        description: '로그인해 있는 동안 Windows Update가 마음대로 재부팅하지 않습니다.',
        originalOnly: true,
        commands: [
          reg('machine', `${POLICY}\\Windows\\WindowsUpdate\\AU`, 'AUOptions', 4),
          reg('machine', `${POLICY}\\Windows\\WindowsUpdate\\AU`, 'NoAutoRebootWithLoggedOnUsers', 1),
        ],
      },
      {
        key: 'longPaths',
        label: '긴 파일 경로 허용',
        description: '260자가 넘는 경로를 지원합니다. 개발할 때 유용합니다.',
        commands: [reg('machine', `${CONTROL}\\FileSystem`, 'LongPathsEnabled', 1)],
      },
      {
        key: 'blockEdge',
        label: 'Microsoft Edge 설치 막기',
        description: 'Edge를 빼고 설치하고, 자동으로 다시 설치되지 않게 합니다. 앱 단계에서 다른 브라우저를 골라 주세요.',
        originalOnly: true,
        commands: blockEdge,
      },
      {
        key: 'disableUac',
        label: '항상 관리자 권한으로 실행',
        description:
          '권한을 묻는 창(UAC) 없이 모든 프로그램이 관리자 권한으로 실행됩니다. 악성 프로그램도 묻지 않고 실행되니 꼭 필요할 때만 켜세요.',
        commands: [reg('machine', 'SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Policies\\System', 'EnableLUA', 0)],
      },
    ],
  },
  {
    title: '마우스와 키보드',
    items: [
      {
        key: 'noMouseAcceleration',
        label: '마우스 가속 끄기',
        description: '손을 움직인 만큼만 포인터가 움직입니다.',
        commands: ['MouseSpeed', 'MouseThreshold1', 'MouseThreshold2'].map((name) =>
          reg('user', 'Control Panel\\Mouse', name, '0'),
        ),
      },
      {
        key: 'noStickyKeys',
        label: '고정 키 알림 끄기',
        description: 'Shift 키를 다섯 번 눌러도 고정 키 창이 뜨지 않습니다.',
        commands: [reg('user', 'Control Panel\\Accessibility\\StickyKeys', 'Flags', '506')],
      },
    ],
  },
  {
    title: '전원',
    items: [
      {
        key: 'neverSleep',
        label: '전원 연결 중 절전 안 함',
        description: '충전기를 꽂아 둔 동안 PC가 잠들지 않습니다.',
        commands: [{ stage: 'logon', run: 'powercfg.exe /change standby-timeout-ac 0' }],
      },
      {
        key: 'screenAlwaysOn',
        label: '전원 연결 중 화면 끄지 않음',
        description: '충전기를 꽂아 둔 동안 화면이 꺼지지 않습니다.',
        commands: [{ stage: 'logon', run: 'powercfg.exe /change monitor-timeout-ac 0' }],
      },
      {
        key: 'noFastStartup',
        label: '빠른 시작 끄기',
        description: '종료할 때 완전히 끕니다. 부팅은 조금 느려질 수 있습니다.',
        commands: [reg('machine', `${CONTROL}\\Session Manager\\Power`, 'HiberbootEnabled', 0)],
      },
    ],
  },
]

export const prefItems = prefGroups.flatMap((group) => group.items)

const keysOn: PrefKey[] = [
  'showExtensions',
  'disableAds',
  'minimalDiagnostics',
  'disableSuggestions',
  'allowOffline',
]

export const defaultPrefs = Object.fromEntries(
  prefItems.map(({ key }) => [key, keysOn.includes(key)]),
) as Record<PrefKey, boolean>

/** 설치할 때 뺄 수 있는 기본 앱. id는 Windows 앱 패키지 이름이다. */
export const builtInApps: { id: string; name: string }[] = [
  { id: 'Clipchamp.Clipchamp', name: 'Clipchamp' },
  { id: 'Microsoft.Copilot', name: 'Copilot' },
  { id: 'MSTeams', name: 'Teams' },
  { id: 'Microsoft.OutlookForWindows', name: '새 Outlook' },
  { id: 'Microsoft.MicrosoftOfficeHub', name: 'Microsoft 365' },
  { id: 'Microsoft.GamingApp', name: 'Xbox' },
  { id: 'Microsoft.MicrosoftSolitaireCollection', name: 'Solitaire' },
  { id: 'Microsoft.BingNews', name: '뉴스' },
  { id: 'Microsoft.BingWeather', name: '날씨' },
  { id: 'Microsoft.Todos', name: 'To Do' },
  { id: 'Microsoft.PowerAutomateDesktop', name: 'Power Automate' },
  { id: 'Microsoft.YourPhone', name: '휴대폰과 연결' },
  { id: 'Microsoft.WindowsFeedbackHub', name: '피드백 허브' },
  { id: 'Microsoft.GetHelp', name: '도움말' },
]

export const timeZones = [
  { value: 'Korea Standard Time', label: '서울' },
  { value: 'Tokyo Standard Time', label: '도쿄' },
  { value: 'China Standard Time', label: '베이징' },
  { value: 'Taipei Standard Time', label: '타이베이' },
  { value: 'Singapore Standard Time', label: '싱가포르' },
  { value: 'AUS Eastern Standard Time', label: '시드니' },
  { value: 'GMT Standard Time', label: '런던' },
  { value: 'W. Europe Standard Time', label: '베를린' },
  { value: 'Eastern Standard Time', label: '뉴욕' },
  { value: 'Central Standard Time', label: '시카고' },
  { value: 'Mountain Standard Time', label: '덴버' },
  { value: 'Pacific Standard Time', label: '로스앤젤레스' },
  { value: 'UTC', label: '협정 세계시(UTC)' },
]

export const locales = [
  { value: 'ko-KR', label: '한국어(대한민국)' },
  { value: 'en-US', label: '영어(미국)' },
  { value: 'ja-JP', label: '일본어(일본)' },
  { value: 'zh-CN', label: '중국어(중국)' },
]

/** 응답 파일의 LayeredDriver 값 */
export const koreanKeyboards = [
  { value: '2', label: '종류 1: 오른쪽 Alt로 한/영 전환' },
  { value: '3', label: '종류 2: 오른쪽 Ctrl로 한/영 전환' },
  { value: '4', label: '종류 3: Shift+Space로 한/영 전환' },
  { value: '5', label: '103/106키: 한/영 키가 따로 있음' },
]

export const driverModes: { id: DriverMode; title: string; description: string }[] = [
  { id: 'auto', title: '자동으로 준비', description: '지금 쓰는 드라이버를 그대로 넣고, 빠지거나 오래된 것은 Windows Update에서 받습니다.' },
  { id: 'backup', title: '지금 쓰는 드라이버만 사용', description: '현재 드라이버를 새 Windows에 그대로 넣고 새 버전은 찾지 않습니다.' },
  { id: 'windows-update', title: 'Windows Update에 맡기기', description: '지금 드라이버를 가져가지 않습니다. 새 Windows에서 네트워크가 잡히지 않으면 직접 설치해야 합니다.' },
  { id: 'none', title: '설치하지 않음', description: '디스크를 읽는 데 필요한 드라이버만 넣습니다. 나머지는 나중에 직접 설치합니다.' },
]

export const defaultConfig: SetupConfig = {
  iso: null,
  imageIndex: 0,
  language: 'ko-KR',
  unattended: true,
  account: 'local',
  accountName: 'user',
  password: '',
  passwordConfirm: '',
  autoLogon: true,
  pcName: '',
  productKey: '',
  timeZone: 'Korea Standard Time',
  region: 'ko-KR',
  keyboard: 'ko-KR',
  koreanKeyboard: '2',
  prefs: defaultPrefs,
  removeApps: [],
  appIds: ['Google.Chrome', 'Kakao.KakaoTalk', 'Daum.PotPlayer', 'Bandisoft.Bandizip'],
  driverMode: 'auto',
  diskId: '',
  eraseScope: 'windows',
  acknowledged: false,
}

type LanguageDefaults = Pick<SetupConfig, 'language' | 'timeZone' | 'region' | 'keyboard' | 'appIds'>

/** 영어는 쓰는 나라가 많아 지금 PC의 시간대를 따른다. */
const zones: Record<string, string> = {
  'Asia/Seoul': 'Korea Standard Time',
  'Asia/Tokyo': 'Tokyo Standard Time',
  'Asia/Shanghai': 'China Standard Time',
  'Asia/Taipei': 'Taipei Standard Time',
  'Asia/Singapore': 'Singapore Standard Time',
  'Australia/Sydney': 'AUS Eastern Standard Time',
  'Europe/London': 'GMT Standard Time',
  'Europe/Berlin': 'W. Europe Standard Time',
  'America/New_York': 'Eastern Standard Time',
  'America/Chicago': 'Central Standard Time',
  'America/Denver': 'Mountain Standard Time',
  'America/Los_Angeles': 'Pacific Standard Time',
}

const commonApps = ['Google.Chrome', 'VideoLAN.VLC', '7zip.7zip']

/** 앱의 언어에 따라 달라지는 기본값 */
export function languageDefaults(lang: Lang): LanguageDefaults {
  const same = (tag: string, timeZone: string, appIds: string[]) => ({ language: tag, region: tag, keyboard: tag, timeZone, appIds })
  switch (lang) {
    case 'ko':
      return same('ko-KR', 'Korea Standard Time', defaultConfig.appIds)
    case 'ja':
      return same('ja-JP', 'Tokyo Standard Time', commonApps)
    case 'zh':
      return same('zh-CN', 'China Standard Time', commonApps)
    case 'en':
      return same('en-US', zones[Intl.DateTimeFormat().resolvedOptions().timeZone] ?? 'UTC', commonApps)
  }
}

export const defaultConfigFor = (lang: Lang): SetupConfig => ({ ...defaultConfig, ...languageDefaults(lang) })

/** 앱의 언어를 바꾸면 아직 손대지 않은 값만 새 언어의 기본값으로 바꾼다. */
export function followLanguage(config: SetupConfig, before: Lang, after: Lang): SetupConfig {
  const from = languageDefaults(before)
  const to = languageDefaults(after)
  const next = <K extends keyof LanguageDefaults>(key: K) =>
    String(config[key]) === String(from[key]) ? to[key] : config[key]
  return {
    ...config,
    // ISO를 골랐으면 그 안에 든 언어를 지킨다.
    language: config.iso ? config.language : next('language'),
    timeZone: next('timeZone'),
    region: next('region'),
    keyboard: next('keyboard'),
    appIds: next('appIds'),
  }
}
