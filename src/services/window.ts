import { getCurrentWindow } from '@tauri-apps/api/window'

/** 새 Windows를 설정하는 동안 작업 표시줄까지 화면 전체를 덮는다. `onTop`이 false면 다른 창이 위에 올 수 있다. */
export async function coverScreen(onTop = true) {
  const window = getCurrentWindow()
  await window.setFullscreen(true)
  await window.setAlwaysOnTop(onTop)
  await window.setFocus()
}

export async function uncoverScreen() {
  const window = getCurrentWindow()
  await window.setAlwaysOnTop(false)
  await window.setFullscreen(false)
}
