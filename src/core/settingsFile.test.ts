import { describe, expect, it } from 'vitest'
import { defaultConfig } from '../data/prefs'
import type { SetupConfig } from '../types'
import { readSettings, writeSettings } from './settingsFile'

const config: SetupConfig = {
  ...defaultConfig,
  accountName: 'minji',
  password: '비밀1234',
  passwordConfirm: '비밀1234',
  productKey: 'AAAAA-BBBBB-CCCCC-DDDDD-EEEEE',
  pcName: 'MINJI-PC',
  prefs: { ...defaultConfig.prefs, darkMode: true, showExtensions: false },
  removeApps: ['MSTeams'],
  appIds: ['Valve.Steam', 'Git.Git'],
  driverMode: 'backup',
  diskId: '{disk}',
  acknowledged: true,
}
const file = (settings: unknown, rest = {}) => JSON.stringify({ app: 'MosinTools', version: 1, settings, ...rest })

describe('설정 파일', () => {
  it('저장한 설정을 그대로 불러온다', () => {
    const { settings, missingApps } = readSettings(`\uFEFF${writeSettings(config)}`)
    expect(config).toMatchObject(settings)
    expect(settings).toMatchObject({ accountName: 'minji', appIds: ['Valve.Steam', 'Git.Git'], driverMode: 'backup' })
    expect(missingApps).toBe(0)
  })
  it('비밀번호, 제품 키, 디스크 선택과 삭제 확인은 저장하지 않는다', () => {
    const text = writeSettings(config)
    for (const secret of [config.password, config.productKey, config.diskId]) expect(text).not.toContain(secret)
    expect(Object.keys(JSON.parse(text).settings)).not.toContain('acknowledged')
  })
  it('파일에 끼워 넣은 디스크 선택과 삭제 확인을 무시한다', () => {
    const { settings } = readSettings(file({ diskId: '{x}', eraseScope: 'disk', acknowledged: true, password: 'x' }))
    for (const key of ['diskId', 'eraseScope', 'acknowledged', 'password']) expect(settings).not.toHaveProperty(key)
  })
  it('모르는 값은 기본값으로 바꾸고, 목록에 없는 앱은 센다', () => {
    const { settings, missingApps } = readSettings(
      file({
        appIds: ['Git.Git', 'Git.Git', '없는.앱', 3],
        prefs: { darkMode: 'yes', evil: true },
        removeApps: ['C:\\Windows'],
        accountName: 'a/b',
        pcName: '이름',
        timeZone: 'x',
        driverMode: 'x',
      }),
    )
    expect(settings.appIds).toEqual(['Git.Git'])
    expect(missingApps).toBe(1)
    expect(settings).toMatchObject({ prefs: defaultConfig.prefs, removeApps: [], accountName: 'user', pcName: '' })
    expect(settings).toMatchObject({ timeZone: defaultConfig.timeZone, driverMode: 'auto' })
  })
  it('다른 파일이나 더 새로운 형식은 거절한다', () => {
    for (const text of ['', '{', '[]', 'null', '{"app":"other","version":1,"settings":{}}', file(null)]) {
      expect(() => readSettings(text)).toThrow('설정 파일이 아닙니다')
    }
    expect(() => readSettings(file({}, { version: 2 }))).toThrow('업데이트')
  })
})
