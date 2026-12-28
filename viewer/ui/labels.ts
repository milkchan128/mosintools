import { apps } from '../../src/data/catalog'
import type { Entry } from './api'

const TIME_ZONE = 'Asia/Seoul'
const DAY = 86_400_000

const numbers = new Intl.NumberFormat('ko-KR')
const dateTime = new Intl.DateTimeFormat('ko-KR', {
  timeZone: TIME_ZONE,
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
})
// 이미 한국 날짜로 센 값이라 다시 옮기지 않는다.
const shortDay = new Intl.DateTimeFormat('ko-KR', { timeZone: 'UTC', month: 'numeric', day: 'numeric' })
const longDay = new Intl.DateTimeFormat('ko-KR', { timeZone: 'UTC', month: 'long', day: 'numeric', weekday: 'short' })

export const formatNumber = (n: number) => numbers.format(n)
export const formatAt = (at: number) => dateTime.format(at)
export const formatDay = (day: number) => shortDay.format(day * DAY)
export const formatLongDay = (day: number) => longDay.format(day * DAY)

export function formatAgo(at: number) {
  const minutes = Math.floor((Date.now() - at) / 60_000)
  if (minutes < 1) return '방금'
  if (minutes < 60) return `${minutes}분 전`
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)}시간 전`
  return `${Math.floor(minutes / 60 / 24)}일 전`
}

/** 무작위 번호는 앞부분만 보여 줘도 구분된다. */
export const shortId = (id: string) => id.slice(0, 8)

const screens: Record<string, string> = {
  home: '홈',
  'reinstall-configure': '재설치 설정',
  'reinstall-prepare': '재설치 준비',
  'reinstall-setup': '새 Windows 설정',
  manage: '드라이버 및 앱',
  activation: '정품 인증',
  settings: '설정',
}
export const screenName = (name: string) => screens[name] ?? name

const languages: Record<string, string> = { ko: '한국어', en: '영어', ja: '일본어', zh: '중국어(간체)' }
export const languageName = (name: string) => languages[name] ?? name

/** buildTasks.ts의 작업 이름 */
const tasks: Record<string, string> = {
  'prepare:verify': 'PC와 ISO 확인',
  'prepare:copy-iso': '설치 파일 복사',
  'prepare:drivers': '드라이버 준비',
  'prepare:environment': '설치 환경 준비',
  'prepare:reboot': '재부팅 준비',
  'finish:desktop': '바탕 화면 준비',
  'finish:desktop-refresh': '바탕 화면 준비',
  'finish:cleanup': '설치 뒷정리',
  'finish:network': '인터넷 연결 확인',
  'finish:driver-restore': '드라이버 이어받기',
  'finish:driver-update': 'Windows Update 드라이버',
}
const appNames = new Map(apps.map((app) => [`app:${app.id}`, app.name]))

export const taskName = (name: string) => tasks[name] ?? appNames.get(name) ?? name.replace(/^(app|driver):/, '')

export const kindName: Record<Entry['kind'], string> = {
  start: '실행',
  screen: '화면',
  task: '작업',
  log: '로그',
  error: '오류',
  crash: '비정상 종료',
}

export function parseData(data: string | null): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(data ?? '{}')
    return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

/** 기록 하나를 한 줄로 풀어 쓴다. */
export function describe(entry: Entry): string {
  const data = parseData(entry.data)
  if (entry.kind === 'start') return [data.windows, data.build, data.processor, data.memory, data.graphics].filter(Boolean).join(' · ') || '앱을 켰습니다.'
  if (entry.kind === 'screen') return screenName(entry.name ?? '')
  if (entry.kind === 'task') return `${taskName(entry.name ?? '')} ${data.ok ? '완료' : '실패'}`
  const place = entry.name ? `[${taskName(entry.name)}] ` : ''
  return `${place}${entry.message ?? ''}${entry.code ? ` (${entry.code})` : ''}`
}
