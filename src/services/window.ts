import { getCurrentWindow } from '@tauri-apps/api/window'

/** 새 Windows를 설정하는 동안 작업 표시줄까지 화면 전체를 덮는다. */
export async function coverScreen() {
  const window = getCurrentWindow()
  await window.setFullscreen(true)
  await window.setAlwaysOnTop(true)
  await window.setFocus()
}

export async function uncoverScreen() {
  const window = getCurrentWindow()
  await window.setAlwaysOnTop(false)
  await window.setFullscreen(false)
}
