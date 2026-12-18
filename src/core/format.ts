const TIME_ZONE = 'Asia/Seoul'

const numberFormat = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 1 })
const timeFormat = new Intl.DateTimeFormat('ko-KR', {
  timeZone: TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
})
const dateTimeFormat = new Intl.DateTimeFormat('ko-KR', {
  timeZone: TIME_ZONE,
  month: 'long',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

const trayTimeFormat = new Intl.DateTimeFormat('ko-KR', {
  timeZone: TIME_ZONE,
  hour: 'numeric',
  minute: '2-digit',
})
const trayDateFormat = new Intl.DateTimeFormat('sv-SE', { timeZone: TIME_ZONE })

export const formatTime = (date: Date) => timeFormat.format(date)
export const formatDateTime = (date: Date) => dateTimeFormat.format(date)

/** 한국어 Windows의 작업 표시줄 시계와 같은 형식 */
export const formatTrayClock = (date: Date) => ({
  time: trayTimeFormat.format(date),
  date: trayDateFormat.format(date),
})

export function formatGb(gb: number): string {
  return gb < 1 ? `${numberFormat.format(Math.round(gb * 1024))}MB` : `${numberFormat.format(gb)}GB`
}

/** 남은 시간을 어림해서 알려 준다. */
export function formatLeft(seconds: number): string {
  if (seconds < 60) return '1분 안에 끝남'
  const minutes = Math.round(seconds / 60)
  return minutes < 60 ? `약 ${minutes}분 남음` : `약 ${Math.floor(minutes / 60)}시간 ${minutes % 60}분 남음`
}

export function formatMb(mb: number): string {
  return mb >= 1024 ? `${numberFormat.format(mb / 1024)}GB` : `${numberFormat.format(Math.round(mb))}MB`
}
