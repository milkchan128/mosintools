import { getLang, langTag, t } from '../i18n'

const TIME_ZONE = 'Asia/Seoul'

/** 앱의 언어에 맞는 형식을 언어마다 한 번만 만든다. */
function byLanguage<T>(make: (tag: string) => T): () => T {
  const made = new Map<string, T>()
  return () => {
    const tag = langTag()
    if (!made.has(tag)) made.set(tag, make(tag))
    return made.get(tag)!
  }
}

const numberFormat = byLanguage((tag) => new Intl.NumberFormat(tag, { maximumFractionDigits: 1 }))
const timeFormat = byLanguage(
  (tag) =>
    new Intl.DateTimeFormat(tag, {
      timeZone: TIME_ZONE,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    }),
)
const dateTimeFormat = byLanguage(
  (tag) =>
    new Intl.DateTimeFormat(tag, {
      timeZone: TIME_ZONE,
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }),
)
const trayTimeFormat = byLanguage(
  (tag) => new Intl.DateTimeFormat(tag, { timeZone: TIME_ZONE, hour: 'numeric', minute: '2-digit' }),
)
const trayDateFormats = {
  ko: new Intl.DateTimeFormat('sv-SE', { timeZone: TIME_ZONE }),
  en: new Intl.DateTimeFormat('en-US', { timeZone: TIME_ZONE }),
  ja: new Intl.DateTimeFormat('ja-JP', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }),
  zh: new Intl.DateTimeFormat('zh-CN', { timeZone: TIME_ZONE }),
}

export const formatTime = (date: Date) => timeFormat().format(date)
export const formatDateTime = (date: Date) => dateTimeFormat().format(date)

/** 그 언어 Windows의 작업 표시줄 시계와 같은 형식 */
export const formatTrayClock = (date: Date) => ({
  time: trayTimeFormat().format(date),
  date: trayDateFormats[getLang()].format(date),
})

export function formatGb(gb: number): string {
  return gb < 1 ? `${numberFormat().format(Math.round(gb * 1024))}MB` : `${numberFormat().format(gb)}GB`
}

/** 남은 시간을 어림해서 알려 준다. */
export function formatLeft(seconds: number): string {
  if (seconds < 60) return t('1분 안에 끝남')
  const minutes = Math.round(seconds / 60)
  return minutes < 60 ? t('약 {minutes}분 남음', { minutes }) : t('약 {hours}시간 {minutes}분 남음', { hours: Math.floor(minutes / 60), minutes: minutes % 60 })
}

export function formatMb(mb: number): string {
  return mb >= 1024 ? `${numberFormat().format(mb / 1024)}GB` : `${numberFormat().format(Math.round(mb))}MB`
}
