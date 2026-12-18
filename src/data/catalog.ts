import type { AppCategory, AppItem } from '../types'

export const categories: { id: AppCategory; name: string }[] = [
  { id: 'browser', name: '브라우저' },
  { id: 'chat', name: '메신저' },
  { id: 'media', name: '미디어' },
  { id: 'work', name: '문서' },
  { id: 'dev', name: '개발' },
  { id: 'tool', name: '도구' },
]

/** 설치할 수 있는 앱. id는 winget 저장소의 패키지 ID다. */
export const apps: AppItem[] = [
  { id: 'Google.Chrome', name: 'Google Chrome', summary: '웹 브라우저', category: 'browser' },
  { id: 'Mozilla.Firefox', name: 'Mozilla Firefox', summary: '웹 브라우저', category: 'browser' },
  { id: 'Kakao.KakaoTalk', name: '카카오톡', summary: '메신저', category: 'chat' },
  { id: 'Discord.Discord', name: 'Discord', summary: '음성 통화와 채팅', category: 'chat' },
  { id: 'SlackTechnologies.Slack', name: 'Slack', summary: '업무용 메신저', category: 'chat' },
  { id: 'VideoLAN.VLC', name: 'VLC', summary: '동영상 재생', category: 'media' },
  { id: 'Daum.PotPlayer', name: '팟플레이어', summary: '동영상 재생', category: 'media' },
  { id: 'OBSProject.OBSStudio', name: 'OBS Studio', summary: '화면 녹화와 방송', category: 'media' },
  { id: 'TheDocumentFoundation.LibreOffice', name: 'LibreOffice', summary: '문서, 표, 발표 자료', category: 'work' },
  { id: 'Notion.Notion', name: 'Notion', summary: '메모와 문서 정리', category: 'work' },
  { id: 'Microsoft.VisualStudioCode', name: 'Visual Studio Code', summary: '코드 편집기', category: 'dev' },
  { id: 'Git.Git', name: 'Git', summary: '버전 관리', category: 'dev' },
  { id: 'OpenJS.NodeJS.LTS', name: 'Node.js LTS', summary: 'JavaScript 런타임', category: 'dev' },
  { id: 'Bandisoft.Bandizip', name: '반디집', summary: '압축과 압축 풀기', category: 'tool' },
  { id: 'Microsoft.PowerToys', name: 'Microsoft PowerToys', summary: 'Windows 편의 기능 모음', category: 'tool' },
  { id: 'voidtools.Everything', name: 'Everything', summary: '파일 빠른 검색', category: 'tool' },
  { id: 'ShareX.ShareX', name: 'ShareX', summary: '화면 캡처', category: 'tool' },
]
