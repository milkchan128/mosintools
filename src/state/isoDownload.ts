import { useSyncExternalStore } from 'react'
import { chooseIso } from '../core/windowsImage'
import { api, errorCode, errorText } from '../services/api'
import { IsoError, readIso } from '../services/isoReader'
import type { LogLevel, SetupConfig, WindowsVersion } from '../types'

type Download =
  | { step: 'idle'; error?: string }
  /** reading: 받은 ISO나 고른 ISO에서 에디션을 읽는 중 */
  | { step: 'find' | 'reading' | 'cancelling' }
  /** speed: 초당 바이트. 아직 모르면 0이다. */
  | { step: 'download' | 'verify'; done: number; total: number; speed: number }

interface Target {
  updateConfig: (patch: Partial<SetupConfig>) => void
  log: (level: LogLevel, message: string) => void
}

/** 속도를 구할 때 보는 시간(ms) */
const WINDOW = 5000

// 다른 화면으로 옮겨도 다운로드가 이어지게 모듈에 둔다.
let state: Download = { step: 'idle' }
const listeners = new Set<() => void>()

function set(next: Download) {
  state = next
  listeners.forEach((listener) => listener())
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export const useIsoDownload = () => useSyncExternalStore(subscribe, () => state)

/** ISO 안의 에디션을 읽어 설정에 넣는다. */
export async function openIso(path: string, { updateConfig, log }: Target) {
  set({ step: 'reading' })
  updateConfig({ iso: null })
  try {
    const size = await api.isoSize(path)
    const info = await readIso({ size, read: (start, length) => api.readIso(path, start, length) }, path)
    updateConfig(chooseIso(info))
    log('info', `${info.fileName}에서 설치할 수 있는 Windows ${info.images.length}개를 찾았습니다.`)
    set({ step: 'idle' })
  } catch (cause) {
    const error = cause instanceof IsoError ? cause.message : '파일을 읽지 못했습니다. 파일을 다시 선택해 주세요.'
    log('error', `${path}: ${error}`)
    set({ step: 'idle', error })
  }
}

export async function downloadIso(version: WindowsVersion, folder: string, target: Target) {
  if (state.step !== 'idle') return
  set({ step: 'find' })
  // 받는 동안 이전에 고른 ISO로 재설치를 시작하지 않게 한다.
  target.updateConfig({ iso: null })
  target.log('info', `Microsoft에서 Windows ${version} ISO를 받습니다.`)
  let samples: { at: number; done: number }[] = []
  try {
    const path = await api.downloadIso(version, folder, ({ step, done, total }) => {
      if (state.step === 'cancelling' || step === 'find') return
      const now = performance.now()
      if (state.step !== step) samples = []
      samples = [...samples.filter((s) => now - s.at < WINDOW), { at: now, done }]
      const first = samples[0]
      const speed = now - first.at > 900 ? ((done - first.done) / (now - first.at)) * 1000 : 0
      set({ step, done, total, speed })
    })
    target.log('info', `Windows ISO를 받았습니다. ${path}`)
    await openIso(path, target)
  } catch (cause) {
    const code = errorCode(cause)
    if (code === 'MT-5000') {
      target.log('info', 'Windows ISO 다운로드를 취소했습니다.')
      set({ step: 'idle' })
      return
    }
    const error = `${errorText(cause)}${code ? ` 오류 코드: ${code}` : ''}`
    target.log('error', `Windows ISO를 받지 못했습니다. ${error}`)
    set({ step: 'idle', error })
  }
}

export function cancelIsoDownload() {
  set({ step: 'cancelling' })
  void api.cancelIsoDownload()
}
