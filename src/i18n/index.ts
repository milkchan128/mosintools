import { Fragment, createElement, useSyncExternalStore } from 'react'
import type { ReactNode } from 'react'
import { messages } from './messages'
import { nativeMessages } from './native'

export type Lang = 'ko' | 'en' | 'ja' | 'zh'

/** 언어 이름은 어떤 언어로 보고 있어도 알아볼 수 있게 그 언어로 적는다. */
export const languages: { value: Lang; label: string; tag: string }[] = [
  { value: 'ko', label: '한국어', tag: 'ko-KR' },
  { value: 'en', label: 'English', tag: 'en-US' },
  { value: 'ja', label: '日本語', tag: 'ja-JP' },
  { value: 'zh', label: '简体中文', tag: 'zh-CN' },
]

const KEY = 'mosintools.language'
const column = { en: 0, ja: 1, zh: 2 }

export const isLang = (value: unknown): value is Lang => languages.some((l) => l.value === value)

function detect(): Lang {
  // 테스트처럼 화면이 없는 곳에서는 원문을 쓴다.
  if (typeof window === 'undefined') return 'ko'
  try {
    const saved = localStorage.getItem(KEY)
    if (isLang(saved)) return saved
  } catch {
    // 저장소를 쓸 수 없으면 Windows의 언어를 따른다.
  }
  const system = navigator.language.slice(0, 2).toLowerCase()
  return isLang(system) ? system : 'en'
}

let current = detect()
const listeners = new Set<() => void>()
const mark = () => {
  if (typeof document !== 'undefined') document.documentElement.lang = langTag()
}

export const getLang = () => current
export const langTag = (lang = current) => languages.find((l) => l.value === lang)!.tag

export function setLang(lang: Lang) {
  current = lang
  mark()
  try {
    localStorage.setItem(KEY, lang)
  } catch {
    // 저장하지 못하면 이번 실행에서만 유지한다.
  }
  listeners.forEach((listener) => listener())
}
mark()

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export const useLang = () => useSyncExternalStore(subscribe, getLang)

type Values = Record<string, string | number>

const lookup = (text: string): string | undefined =>
  current === 'ko' ? text : (messages[text] ?? nativeMessages[text])?.[column[current]]

/** {이름}은 값으로, {이름|하나일 때|여럿일 때}는 수에 맞는 말로 바꾼다. */
const SLOT = /\{(\w+)(?:\|([^|}]*)\|([^|}]*))?\}/g

const fill = (template: string, values: Values) =>
  template.replace(SLOT, (all, name: string, one?: string, many?: string) =>
    one === undefined ? String(values[name] ?? all) : Number(values[name]) === 1 ? one : many!,
  )

/** 한국어 원문을 지금 언어로 바꾼다. 번역이 없으면 원문을 그대로 쓴다. */
export function t(text: string, values: Values = {}): string {
  return fill(lookup(text) ?? text, values)
}

/** 굵은 글씨처럼 요소가 섞인 문장을 번역한다. */
export function tx(text: string, values: Record<string, ReactNode>): ReactNode {
  const template = lookup(text) ?? text
  const parts: ReactNode[] = []
  let from = 0
  for (const match of template.matchAll(SLOT)) {
    const [all, name, one, many] = match
    parts.push(template.slice(from, match.index), one === undefined ? values[name] : Number(values[name]) === 1 ? one : many)
    from = match.index + all.length
  }
  parts.push(template.slice(from))
  return createElement(Fragment, null, ...parts)
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** 값이 섞인 Rust 문구를 알아보는 식. 원문의 {1}, {2} 자리에 무엇이든 올 수 있다. */
const patterns = Object.keys(nativeMessages)
  .filter((key) => key.includes('{'))
  .map((key) => ({ key, test: new RegExp(`^${key.split(/\{\d\}/).map(escape).join('([\\s\\S]*?)')}$`) }))

/** Rust가 한국어로 보낸 문구를 번역한다. 아는 문구가 아니면 Windows가 알려 준 내용이므로 그대로 둔다. */
export function tm(text: string): string {
  if (current === 'ko' || !text) return text
  const exact = lookup(text)
  if (exact) return exact
  for (const { key, test } of patterns) {
    const found = test.exec(text)
    if (found) return fill(lookup(key) ?? key, Object.fromEntries(found.slice(1).map((v, i) => [i + 1, tm(v)])))
  }
  const inner = /^(\s*\()([\s\S]*)(\))$/.exec(text)
  return inner ? inner[1] + tm(inner[2]) + inner[3] : text
}
