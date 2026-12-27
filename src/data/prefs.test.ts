import { afterEach, describe, expect, it } from 'vitest'
import { layeredDriver } from '../core/unattend'
import { chooseIso } from '../core/windowsImage'
import { languages, setLang } from '../i18n'
import { sampleIso } from '../test/fixtures'
import { apps } from './catalog'
import { defaultConfigFor, followLanguage, languageDefaults, locales, timeZones } from './prefs'

afterEach(() => setLang('ko'))

describe('언어별 기본값', () => {
  it('고를 수 있는 값만 쓴다', () => {
    for (const { value } of languages) {
      const { language, region, keyboard, timeZone, appIds } = languageDefaults(value)
      for (const tag of [language, region, keyboard]) expect(locales.map((l) => l.value)).toContain(tag)
      expect(timeZones.map((z) => z.value)).toContain(timeZone)
      for (const id of appIds) expect(apps.map((a) => a.id)).toContain(id)
    }
  })

  it('언어를 바꾸면 손대지 않은 값만 따라간다', () => {
    const ko = defaultConfigFor('ko')
    expect(followLanguage(ko, 'ko', 'ja')).toEqual(defaultConfigFor('ja'))
    const edited = followLanguage({ ...ko, keyboard: 'en-US', appIds: ['Mozilla.Firefox'] }, 'ko', 'zh')
    expect(edited).toMatchObject({ keyboard: 'en-US', appIds: ['Mozilla.Firefox'], region: 'zh-CN', timeZone: 'China Standard Time' })
  })

  it('ISO를 골랐으면 그 언어를 지킨다', () => {
    const config = { ...defaultConfigFor('ko'), ...chooseIso(sampleIso) }
    expect(followLanguage(config, 'ko', 'ja')).toMatchObject({ language: 'ko-KR', region: 'ja-JP' })
  })

  it('ISO에 앱의 언어가 있으면 먼저 고르고, 없으면 첫 언어를 고른다', () => {
    setLang('en')
    expect(chooseIso(sampleIso).language).toBe('en-US')
    setLang('ja')
    expect(chooseIso(sampleIso).language).toBe('ko-KR')
  })

  it('한국어와 일본어 키보드에만 키보드 종류를 적는다', () => {
    const type = (keyboard: string) => layeredDriver({ keyboard, koreanKeyboard: '3' } as Parameters<typeof layeredDriver>[0])
    expect([type('ko-KR'), type('ja-JP'), type('zh-CN'), type('en-US')]).toEqual([3, 6, null, null])
  })
})
