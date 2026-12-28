import { api } from './api'
import type { TrackEvent } from './api'
import { getLang } from '../i18n'
import type { PcInfo } from '../types'

/** 기록하지 못해도 하던 일에는 영향을 주지 않는다. */
export const track = (event: TrackEvent) => void api.track(event).catch(() => {})

/** 앱을 켰다고 알린다. PC 이름은 보내지 않는다. */
export function trackStart({ windows, build, arch, processor, memory, graphics, uefi, secureBoot }: PcInfo) {
  track({ kind: 'start', data: { language: getLang(), windows, build, arch, processor, memory, graphics, uefi, secureBoot } })
}

/** 같은 오류가 끝없이 반복되어도 한 번 켤 때 이만큼만 보낸다. */
const CRASH_LIMIT = 20
let crashes = 0

function trackCrash(error: unknown, name: string) {
  if (++crashes > CRASH_LIMIT) return
  const message = error instanceof Error ? `${error.message}\n${error.stack ?? ''}` : String(error)
  track({ kind: 'crash', name, message })
}

/** 화면에서 아무도 처리하지 않은 오류를 기록한다. */
export function watchCrashes() {
  window.addEventListener('error', (e) => trackCrash(e.error ?? e.message, 'error'))
  window.addEventListener('unhandledrejection', (e) => trackCrash(e.reason, 'unhandledrejection'))
}
