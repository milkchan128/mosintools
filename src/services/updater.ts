import { getVersion } from '@tauri-apps/api/app'
import { check } from '@tauri-apps/plugin-updater'
import type { Update } from '@tauri-apps/plugin-updater'

const AUTO_KEY = 'mosintools.autoUpdate'
const TRIED_KEY = 'mosintools.triedUpdate'

export const isAutoUpdate = () => localStorage.getItem(AUTO_KEY) !== 'off'
export const setAutoUpdate = (on: boolean) => localStorage.setItem(AUTO_KEY, on ? 'on' : 'off')

export const appVersion = getVersion

export const findUpdate = (timeout = 15_000) => check({ timeout })

/** 새 버전을 받아 설치한다. 성공하면 앱이 닫혔다가 새 버전으로 다시 열린다. */
export async function installUpdate(update: Update, onProgress: (progress: number) => void) {
  let total = 0
  let received = 0
  await update.downloadAndInstall((event) => {
    if (event.event === 'Started') total = event.data.contentLength ?? 0
    if (event.event === 'Progress') {
      received += event.data.chunkLength
      if (total) onProgress(Math.min(1, received / total))
    }
  })
}

/** 앱을 켤 때 부른다. 설치에 실패한 버전을 켤 때마다 다시 시도하지는 않는다. */
export async function updateOnStart(onStart: (version: string) => void, onProgress: (progress: number) => void) {
  if (import.meta.env.DEV || !isAutoUpdate()) return
  const update = await findUpdate(5000)
  if (!update || localStorage.getItem(TRIED_KEY) === update.version) return
  localStorage.setItem(TRIED_KEY, update.version)
  onStart(update.version)
  await installUpdate(update, onProgress)
}
