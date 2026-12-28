import { readFileSync } from 'node:fs'
import { globSync } from 'node:fs'
import { parseSync } from 'vite'
import { afterEach, describe, expect, it } from 'vitest'
import { getLang, setLang, t, tm } from './index'
import { messages } from './messages'
import { nativeMessages } from './native'

const KOREAN = /[가-힣]/
/** 개발자만 보는 오류와, 언어와 상관없이 그대로 쓰는 입력기 표시 */
const untranslated = /안에서만 사용할 수 있습니다|^가$/

interface Node {
  type: string
  value?: unknown
  quasis?: { value: { cooked: string } }[]
}

/** 화면 코드에 적힌 한국어 문자열을 모은다. 번역할 수 없는 모양으로 적힌 것은 따로 담는다. */
function readScreens() {
  const keys = new Set<string>()
  const wrong: string[] = []
  const walk = (file: string, node: Node) => {
    if (node.type === 'TSLiteralType') return
    if (typeof node.value === 'string' && KOREAN.test(node.value)) {
      if (node.type === 'JSXText') wrong.push(`${file}: ${node.value.trim()}`)
      else if (!untranslated.test(node.value)) keys.add(node.value)
    }
    if (node.type === 'TemplateLiteral' && node.quasis!.some((part) => KOREAN.test(part.value.cooked))) {
      wrong.push(`${file}: ${node.quasis!.map((part) => part.value.cooked).join('…')}`)
    }
    for (const child of Object.values(node).flat()) {
      if (child && typeof child === 'object' && typeof (child as Node).type === 'string') walk(file, child as Node)
    }
  }
  for (const file of globSync('src/**/*.{ts,tsx}')) {
    if (/\.test\.|[\\/]test[\\/]|[\\/]i18n[\\/]/.test(file)) continue
    walk(file, parseSync(file, readFileSync(file, 'utf-8')).program as unknown as Node)
  }
  return { keys, wrong }
}

/** Rust가 화면으로 보내는 한국어 문자열. {}와 {이름}은 차례대로 {1}, {2}로 바꾼다. */
function readNative() {
  const keys = new Set<string>()
  for (const file of globSync('{src-tauri,installer}/src/*.rs')) {
    const code = readFileSync(file, 'utf-8')
      .split('#[cfg(test)]')[0]
      .split(/\r?\n/)
      .filter((line) => !/^\s*(\/\/|#)/.test(line) && !/\.expect\(|\/\* ──/.test(line))
      .join('\n')
    for (const [, double, single] of code.matchAll(/"((?:[^"\\\n]|\\.)*)"|throw \(?'([^'\n]*)'/g)) {
      const text = double ?? single
      if (!KOREAN.test(text) || text.includes('{throw ')) continue
      let n = 0
      keys.add(text.trim().replace(/\{[^}]*\}/g, () => `{${++n}}`))
    }
  }
  return keys
}

const slots = (text: string) => [...new Set([...text.matchAll(/\{(\w+)/g)].map((m) => m[1]))].sort()

describe('번역표', () => {
  it('화면의 모든 문구에 번역이 있다', () => {
    const { keys, wrong } = readScreens()
    expect(wrong).toEqual([])
    expect([...keys].filter((key) => !messages[key])).toEqual([])
    expect(Object.keys(messages).filter((key) => !keys.has(key))).toEqual([])
  })

  it('Rust가 보내는 모든 문구에 번역이 있다', () => {
    const keys = readNative()
    expect([...keys].filter((key) => !nativeMessages[key])).toEqual([])
    expect(Object.keys(nativeMessages).filter((key) => !keys.has(key))).toEqual([])
  })

  it('번역에 빈 문구나 한국어가 없고 값이 들어갈 자리가 같다', () => {
    for (const [key, all] of Object.entries({ ...messages, ...nativeMessages })) {
      expect(all, key).toHaveLength(3)
      for (const text of all) {
        expect(text.trim(), key).not.toBe('')
        expect(text, key).not.toMatch(KOREAN)
        expect(slots(text), key).toEqual(slots(key))
      }
    }
  })
})

describe('번역', () => {
  afterEach(() => setLang('ko'))

  it('고른 언어로 바꾸고 값을 넣는다', () => {
    expect(getLang()).toBe('ko')
    expect(t('{n}일', { n: 3 })).toBe('3일')
    setLang('en')
    expect(t('{n}일', { n: 1 })).toBe('1 day')
    expect(t('{n}일', { n: 3 })).toBe('3 days')
    expect(t('목록에 없는 말')).toBe('목록에 없는 말')
    setLang('ja')
    expect(t('설정')).toBe('設定')
  })

  it('Rust가 보낸 문구는 안에 든 이유까지 번역한다', () => {
    setLang('en')
    expect(tm('다시 시도해 주세요.')).toBe('Please try again.')
    expect(tm('디스크를 읽지 못했습니다. (powershell.exe 오류 0x1)')).toBe('Couldn’t read the disks. (powershell.exe error 0x1)')
    expect(tm('Microsoft에서 다운로드 주소를 받지 못했습니다. (응답 없음)')).toBe('Couldn’t get the download link from Microsoft. (no response)')
    expect(tm('C:에 빈 공간이 20GB 필요한데 3GB만 남아 있습니다.')).toBe('C: needs 20GB of free space, but only 3GB is left.')
    expect(tm('Access is denied.')).toBe('Access is denied.')
  })
})
