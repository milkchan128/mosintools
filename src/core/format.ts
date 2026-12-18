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

export const formatTime = (date: Date) => timeFormat.format(date)
export const formatDateTime = (date: Date) => dateTimeFormat.format(date)

export function formatGb(gb: number): string {
  return gb < 1 ? `${numberFormat.format(Math.round(gb * 1024))}MB` : `${numberFormat.format(gb)}GB`
}

export function formatMb(mb: number): string {
  return mb >= 1024 ? `${numberFormat.format(mb / 1024)}GB` : `${numberFormat.format(Math.round(mb))}MB`
}
