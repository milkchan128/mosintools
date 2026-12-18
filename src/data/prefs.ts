import type { DriverMode, PrefKey } from '../types'

interface PrefItem {
  key: PrefKey
  label: string
  description: string
}

export const prefGroups: { title: string; items: PrefItem[] }[] = [
  {
    title: '화면과 탐색기',
    items: [
      { key: 'showExtensions', label: '파일 확장명 표시', description: '파일 이름 뒤에 .docx, .jpg 같은 형식을 보여 줍니다.' },
      { key: 'showHidden', label: '숨김 파일 표시', description: '평소에 보이지 않는 설정 파일도 흐리게 보여 줍니다.' },
      { key: 'taskbarLeft', label: '작업 표시줄 왼쪽 정렬', description: '시작 단추를 화면 왼쪽 끝에 둡니다.' },
      { key: 'darkMode', label: 'Windows 다크 모드', description: 'Windows와 기본 앱을 어둡게 표시합니다.' },
    ],
  },
  {
    title: '개인정보',
    items: [
      { key: 'disableAds', label: '맞춤 광고 끄기', description: '앱이 광고 ID를 사용하지 못하게 합니다.' },
      { key: 'minimalDiagnostics', label: '진단 데이터 최소로 보내기', description: 'Microsoft에 필수 항목만 보냅니다.' },
    ],
  },
  {
    title: '전원',
    items: [
      { key: 'neverSleep', label: '전원 연결 중 절전 안 함', description: '충전기를 꽂아 둔 동안 PC가 잠들지 않습니다.' },
    ],
  },
]

export const prefLabels = Object.fromEntries(
  prefGroups.flatMap((g) => g.items.map((i) => [i.key, i.label])),
) as Record<PrefKey, string>

export const driverModes: { id: DriverMode; title: string; description: string }[] = [
  { id: 'auto', title: '자동으로 찾아서 설치', description: '장치에 맞는 드라이버를 미리 받아 둡니다. 특별한 이유가 없다면 이 방법을 권장합니다.' },
  { id: 'backup', title: '지금 쓰는 드라이버 그대로 사용', description: '현재 드라이버를 복사해 두었다가 다시 설치합니다.' },
  { id: 'windows-update', title: 'Windows Update에 맡기기', description: '설치 후 인터넷에 연결되면 Windows가 직접 찾습니다.' },
  { id: 'none', title: '설치하지 않음', description: '필요한 드라이버를 나중에 직접 설치합니다.' },
]
