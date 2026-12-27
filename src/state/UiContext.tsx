import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { flushSync } from 'react-dom'
import type { ThemeChoice } from '../types'

export type Screen = 'home' | 'reinstall' | 'manage' | 'activation' | 'settings'

export interface Route {
  screen: Screen
  /** 마법사 단계(1~6)나 탭 이름처럼 화면 안의 위치 */
  param?: string
}

export interface Toast {
  id: number
  message: string
}

interface UiValue {
  route: Route
  navigate: (screen: Screen, param?: string) => void
  theme: ThemeChoice
  setTheme: (theme: ThemeChoice, origin?: { x: number; y: number }) => void
  toasts: Toast[]
  notify: (message: string) => void
  /** 사용 방법을 보여 주는 중인지 */
  tutorial: boolean
  openTutorial: () => void
  closeTutorial: () => void
}

const UiContext = createContext<UiValue | null>(null)
const SCREENS: Screen[] = ['home', 'reinstall', 'manage', 'activation', 'settings']
const THEME_KEY = 'mosintools.theme'
const TUTORIAL_KEY = 'mosintools.tutorial'

/** 사용 방법을 이미 봤다고 적어 다음부터는 저절로 열지 않는다. */
export function markTutorialSeen() {
  try {
    localStorage.setItem(TUTORIAL_KEY, 'done')
  } catch {
    // 저장소를 쓸 수 없으면 다음에 다시 보여 준다.
  }
}

function tutorialSeen() {
  try {
    return localStorage.getItem(TUTORIAL_KEY) !== null
  } catch {
    return true
  }
}

export function hrefFor(screen: Screen, param?: string) {
  return `#/${param ? `${screen}/${param}` : screen}`
}

function parseHash(start: Screen = 'home'): Route {
  const [screen, param] = window.location.hash.replace(/^#\//, '').split('/')
  return SCREENS.includes(screen as Screen) ? { screen: screen as Screen, param } : { screen: start }
}

function readTheme(): ThemeChoice {
  try {
    const saved = localStorage.getItem(THEME_KEY)
    return saved === 'light' || saved === 'dark' ? saved : 'system'
  } catch {
    return 'system'
  }
}

const darkQuery = window.matchMedia('(prefers-color-scheme: dark)')
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')

function applyTheme(theme: ThemeChoice) {
  const dark = theme === 'dark' || (theme === 'system' && darkQuery.matches)
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', dark ? '#0c0c0d' : '#f5f5f6')
}

export function UiProvider({ start, welcome, children }: { start: Screen; welcome: boolean; children: ReactNode }) {
  const [route, setRoute] = useState<Route>(() => parseHash(start))
  const [theme, setThemeState] = useState<ThemeChoice>(readTheme)
  const [toasts, setToasts] = useState<Toast[]>([])
  const [tutorial, setTutorial] = useState(() => welcome && !tutorialSeen())
  const toastId = useRef(0)

  useEffect(() => {
    const sync = () => setRoute(parseHash())
    window.addEventListener('popstate', sync)
    window.addEventListener('hashchange', sync)
    return () => {
      window.removeEventListener('popstate', sync)
      window.removeEventListener('hashchange', sync)
    }
  }, [])

  const navigate = useCallback((screen: Screen, param?: string) => {
    setRoute({ screen, param })
    try {
      const href = hrefFor(screen, param)
      if (window.location.hash !== href) window.history.pushState(null, '', href)
    } catch {
      // 샌드박스 iframe에서는 주소를 바꿀 수 없다. 화면 이동은 상태만으로 동작한다.
    }
  }, [])

  useEffect(() => {
    applyTheme(theme)
    const onSystemChange = () => applyTheme(theme)
    darkQuery.addEventListener('change', onSystemChange)
    return () => darkQuery.removeEventListener('change', onSystemChange)
  }, [theme])

  const setTheme = useCallback((next: ThemeChoice, origin?: { x: number; y: number }) => {
    const commit = () => {
      flushSync(() => setThemeState(next))
      applyTheme(next)
    }
    try {
      localStorage.setItem(THEME_KEY, next)
    } catch {
      // 저장소를 쓸 수 없으면 이번 실행에서만 유지한다.
    }
    if (!document.startViewTransition || reducedMotion.matches) {
      commit()
      return
    }
    const root = document.documentElement
    root.style.setProperty('--reveal-x', `${origin?.x ?? window.innerWidth / 2}px`)
    root.style.setProperty('--reveal-y', `${origin?.y ?? 0}px`)
    root.dataset.themeTransition = ''
    const transition = document.startViewTransition(commit)
    void transition.finished.finally(() => delete root.dataset.themeTransition)
  }, [])

  const notify = useCallback((message: string) => {
    const id = ++toastId.current
    setToasts((list) => [...list.slice(-2), { id, message }])
    setTimeout(() => setToasts((list) => list.filter((t) => t.id !== id)), 4200)
  }, [])

  const openTutorial = useCallback(() => setTutorial(true), [])
  const closeTutorial = useCallback(() => {
    markTutorialSeen()
    setTutorial(false)
  }, [])

  const value = useMemo(
    () => ({ route, navigate, theme, setTheme, toasts, notify, tutorial, openTutorial, closeTutorial }),
    [route, navigate, theme, setTheme, toasts, notify, tutorial, openTutorial, closeTutorial],
  )
  return <UiContext value={value}>{children}</UiContext>
}

export function useUi() {
  const value = useContext(UiContext)
  if (!value) throw new Error('UiProvider 안에서만 사용할 수 있습니다.')
  return value
}
