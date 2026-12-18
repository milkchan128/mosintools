import type {
  AppCategory,
  AppItem,
  Disk,
  DriverItem,
  EditionId,
  LanguageId,
  PcInfo,
  UnknownDevice,
  WindowsRelease,
} from '../types'

/* 화면 확인용 목업 데이터. 실제 PC를 읽은 값이 아니다. */

export const pcInfo: PcInfo = {
  deviceName: 'DESKTOP-7K2M',
  windows: 'Windows 11 Home 24H2',
  build: '26100.4652',
  license: 'home',
  processor: 'AMD Ryzen 7 7700',
  memory: '32GB DDR5',
  graphics: 'NVIDIA GeForce RTX 4060',
  firmware: 'UEFI, 보안 부팅 켜짐',
}

export const releases: WindowsRelease[] = [
  {
    id: '11-25h2',
    name: 'Windows 11',
    version: '25H2',
    summary: '특별한 이유가 없다면 이 버전을 권장합니다.',
    sizeMb: 5840,
  },
  {
    id: '11-24h2',
    name: 'Windows 11',
    version: '24H2',
    summary: '지금 이 PC에서 쓰고 있는 버전입니다.',
    sizeMb: 5610,
  },
  {
    id: '10-22h2',
    name: 'Windows 10',
    version: '22H2',
    summary: 'Windows 11에서 실행되지 않는 프로그램이 있을 때만 고르세요.',
    sizeMb: 4720,
    warning: '2025년 10월에 일반 지원이 끝나 보안 업데이트가 제한됩니다.',
  },
]

export const editions: { value: EditionId; label: string }[] = [
  { value: 'home', label: 'Home' },
  { value: 'pro', label: 'Pro' },
  { value: 'education', label: 'Education' },
]

export const languages: { value: LanguageId; label: string }[] = [
  { value: 'ko-KR', label: '한국어' },
  { value: 'en-US', label: 'English (United States)' },
  { value: 'ja-JP', label: '日本語' },
]

export const categories: { id: AppCategory; name: string }[] = [
  { id: 'browser', name: '브라우저' },
  { id: 'chat', name: '메신저' },
  { id: 'media', name: '미디어' },
  { id: 'work', name: '문서' },
  { id: 'dev', name: '개발' },
  { id: 'tool', name: '도구' },
]

export const apps: AppItem[] = [
  { id: 'chrome', name: 'Google Chrome', summary: '웹 브라우저', category: 'browser', sizeMb: 118, version: '143.0', installed: '142.0' },
  { id: 'whale', name: '네이버 웨일', summary: '웹 브라우저', category: 'browser', sizeMb: 104, version: '4.35' },
  { id: 'firefox', name: 'Mozilla Firefox', summary: '웹 브라우저', category: 'browser', sizeMb: 72, version: '146.0' },
  { id: 'kakaotalk', name: '카카오톡', summary: '메신저', category: 'chat', sizeMb: 86, version: '25.11', installed: '25.11' },
  { id: 'discord', name: 'Discord', summary: '음성 통화와 채팅', category: 'chat', sizeMb: 112, version: '1.0.9', installed: '1.0.9' },
  { id: 'slack', name: 'Slack', summary: '업무용 메신저', category: 'chat', sizeMb: 134, version: '4.47' },
  { id: 'vlc', name: 'VLC', summary: '동영상 재생', category: 'media', sizeMb: 44, version: '3.0.21' },
  { id: 'potplayer', name: '팟플레이어', summary: '동영상 재생', category: 'media', sizeMb: 48, version: '25.10', installed: '25.6' },
  { id: 'obs', name: 'OBS Studio', summary: '화면 녹화와 방송', category: 'media', sizeMb: 156, version: '32.0' },
  { id: 'spotify', name: 'Spotify', summary: '음악 감상', category: 'media', sizeMb: 98, version: '1.2.77' },
  { id: 'libreoffice', name: 'LibreOffice', summary: '문서, 표, 발표 자료', category: 'work', sizeMb: 348, version: '25.8' },
  { id: 'hwpviewer', name: '한컴오피스 뷰어', summary: 'HWP 문서 보기', category: 'work', sizeMb: 214, version: '2024' },
  { id: 'notion', name: 'Notion', summary: '메모와 문서 정리', category: 'work', sizeMb: 92, version: '4.21' },
  { id: 'vscode', name: 'Visual Studio Code', summary: '코드 편집기', category: 'dev', sizeMb: 106, version: '1.107', installed: '1.106' },
  { id: 'git', name: 'Git', summary: '버전 관리', category: 'dev', sizeMb: 62, version: '2.52', installed: '2.52' },
  { id: 'nodejs', name: 'Node.js LTS', summary: 'JavaScript 런타임', category: 'dev', sizeMb: 31, version: '24.11' },
  { id: 'bandizip', name: '반디집', summary: '압축과 압축 풀기', category: 'tool', sizeMb: 9, version: '7.40', installed: '7.40' },
  { id: 'powertoys', name: 'Microsoft PowerToys', summary: 'Windows 편의 기능 모음', category: 'tool', sizeMb: 312, version: '0.96' },
  { id: 'everything', name: 'Everything', summary: '파일 빠른 검색', category: 'tool', sizeMb: 3, version: '1.4.1' },
  { id: 'sharex', name: 'ShareX', summary: '화면 캡처', category: 'tool', sizeMb: 56, version: '18.0' },
]

export const drivers: DriverItem[] = [
  { id: 'chipset', name: 'AMD B650 칩셋', device: '메인보드', sizeMb: 78, version: '7.11.26', installed: '7.11.26' },
  { id: 'lan', name: 'Realtek 2.5GbE 컨트롤러', device: '유선 네트워크', sizeMb: 12, version: '1125.21', installed: '1125.21', network: true },
  { id: 'wifi', name: 'MediaTek Wi-Fi 6E MT7922', device: '무선 네트워크', sizeMb: 45, version: '3.5.0', installed: '3.4.2', network: true },
  { id: 'gpu', name: 'NVIDIA GeForce RTX 4060', device: '그래픽', sizeMb: 684, version: '591.44', installed: '580.88', needsReboot: true },
  { id: 'audio', name: 'Realtek High Definition Audio', device: '소리', sizeMb: 212, version: '6.0.9', installed: '6.0.9' },
  { id: 'bluetooth', name: 'MediaTek Bluetooth 어댑터', device: 'Bluetooth', sizeMb: 18, version: '1.1043', installed: '1.1043' },
]

export const unknownDevices: UnknownDevice[] = [
  {
    id: 'unknown-1',
    name: '알 수 없는 장치',
    hardwareId: 'ACPI\\AMDI0105\\0',
    hint: '메인보드 제조사 지원 페이지에서 모델명으로 찾아보세요.',
  },
  {
    id: 'unknown-2',
    name: 'USB 입력 장치',
    hardwareId: 'USB\\VID_3554&PID_F58A',
    hint: '전용 기능을 쓰려면 제조사 프로그램이 필요할 수 있습니다.',
  },
]

export const disks: Disk[] = [
  {
    id: 'disk0',
    index: 0,
    name: 'Samsung SSD 990 PRO 1TB',
    bus: 'NVMe SSD',
    isCurrentSystem: true,
    partitions: [
      { id: 'd0p1', role: 'efi', label: 'EFI 시스템', fileSystem: 'FAT32', sizeGb: 0.1, usedGb: 0.03 },
      { id: 'd0p2', role: 'windows', label: 'Windows', letter: 'C:', fileSystem: 'NTFS', sizeGb: 476.2, usedGb: 312.8 },
      { id: 'd0p3', role: 'recovery', label: '복구', fileSystem: 'NTFS', sizeGb: 0.7, usedGb: 0.6 },
      { id: 'd0p4', role: 'data', label: '자료', letter: 'D:', fileSystem: 'NTFS', sizeGb: 454.5, usedGb: 187.4 },
    ],
  },
  {
    id: 'disk1',
    index: 1,
    name: 'WD Blue 2TB',
    bus: 'SATA HDD',
    isCurrentSystem: false,
    partitions: [
      { id: 'd1p1', role: 'data', label: '보관함', letter: 'E:', fileSystem: 'NTFS', sizeGb: 1863, usedGb: 1204 },
    ],
  },
]
