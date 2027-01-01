import { describe, expect, it } from 'vitest'
import { builtInApps, defaultConfig, defaultPrefs, prefItems } from '../data/prefs'
import { installSampleDevice, sampleIso } from '../test/fixtures'
import type { PrefKey, SetupConfig } from '../types'
import { activePrefs, buildUnattend, manualSteps, refreshesDesktop } from './unattend'
import { validateSettings } from './validate'
import { chooseIso } from './windowsImage'

installSampleDevice()

const base: SetupConfig = { ...defaultConfig, ...chooseIso(sampleIso) }
const allPrefs = Object.fromEntries(prefItems.map((p) => [p.key, true])) as Record<PrefKey, boolean>
const everything: SetupConfig = {
  ...base,
  prefs: allPrefs,
  removeApps: builtInApps.map((a) => a.id),
  accountName: '민지',
  pcName: 'MINJI-PC',
  password: 'a<b>&"c',
  passwordConfirm: 'a<b>&"c',
}
const windows10: SetupConfig = {
  ...everything,
  iso: { ...sampleIso, images: sampleIso.images.map((i) => ({ ...i, build: '19045.2965' })) },
}

describe('무인 설치 응답 파일', () => {
  it('어떤 설정에서도 디스크를 지우는 명령을 넣지 않는다', () => {
    for (const config of [base, everything, windows10, { ...everything, unattended: false }]) {
      for (const target of ['usb', 'app'] as const) {
        expect(buildUnattend(config, target)).not.toMatch(/DiskConfiguration|WillWipeDisk|diskpart|format/i)
      }
    }
  })
  it('고른 에디션, 계정, 이름을 넣고 특수 문자를 안전하게 바꾼다', () => {
    const xml = buildUnattend(everything)
    expect(xml).toContain('<Value>1</Value>')
    expect(xml).toContain('<Name>민지</Name>')
    expect(xml).toContain('<ComputerName>MINJI-PC</ComputerName>')
    expect(xml).toContain('<Value>a&lt;b&gt;&amp;&quot;c</Value>')
    expect(xml).toContain('processorArchitecture="amd64"')
  })
  it('기본 사용자 프로필은 불러온 뒤에 바꾸고 마지막에 내린다', () => {
    const xml = buildUnattend(base)
    const load = xml.indexOf('reg.exe load')
    const edit = xml.indexOf('HideFileExt')
    const unload = xml.indexOf('reg.exe unload')
    expect(load).toBeGreaterThan(0)
    expect(edit).toBeGreaterThan(load)
    expect(unload).toBeGreaterThan(edit)
  })
  it('명령은 응답 파일의 길이 제한을 넘지 않는다', () => {
    const paths = [...buildUnattend(everything).matchAll(/<Path>(.*?)<\/Path>/g)].map((m) => m[1])
    expect(paths.length).toBeGreaterThan(30)
    for (const path of paths) expect(path.replace(/&quot;/g, '"').length).toBeLessThan(260)
  })
  it('Windows 10에는 Windows 11 전용 설정을 넣지 않는다', () => {
    expect(activePrefs(windows10).some((p) => p.win11)).toBe(false)
    expect(buildUnattend(windows10)).not.toContain('LabConfig')
    expect(buildUnattend(everything)).toContain('BypassTPMCheck')
  })
  it('직접 설정하면 계정과 처음 화면 항목을 넣지 않고 세부 설정은 남긴다', () => {
    const xml = buildUnattend({ ...everything, unattended: false })
    expect(xml).not.toMatch(/LocalAccount|AutoLogon|<OOBE>|민지|a&lt;b/)
    expect(xml).toContain('HideFileExt')
  })
})

describe('MosinTools로 재설치할 때 쓰는 응답 파일', () => {
  const productKey = 'AAAAA-BBBBB-CCCCC-DDDDD-EEEEE'
  it('설치 프로그램 설정을 빼고, 로그인 뒤에 앱을 설치해 이어 간다', () => {
    const xml = buildUnattend(base, 'app')
    expect(xml).not.toContain('pass="windowsPE"')
    const install = xml.indexOf('MosinTools-setup.exe&quot; /S')
    expect(install).toBeGreaterThan(0)
    expect(xml.indexOf('MosinTools.exe&quot;', install + 10)).toBeGreaterThan(install)
    expect(buildUnattend(base)).not.toContain('MosinTools')
  })
  it('직접 설정하는 방식이어도 이어하기는 남긴다', () => {
    expect(buildUnattend({ ...base, unattended: false }, 'app')).toContain('MosinTools-setup.exe')
  })
  it('제품 키는 사용자가 넣었을 때만 쓴다', () => {
    expect(buildUnattend(base, 'app')).not.toContain('ProductKey')
    expect(buildUnattend({ ...base, productKey }, 'app')).toContain(`<ProductKey>${productKey}</ProductKey>`)
  })
})

describe('탐색기 다시 열기', () => {
  const dark = { ...base, prefs: { ...base.prefs, darkMode: true } }
  it('탐색기를 끝내면 반드시 다시 연다', () => {
    const kill = buildUnattend(dark).match(/<CommandLine>(.*taskkill.*)<\/CommandLine>/)?.[1]
    expect(kill).toContain('&amp;&amp; start C:\\Windows\\explorer.exe')
    expect(buildUnattend(base)).not.toContain('taskkill')
  })
  it('앱으로 설치할 때는 끝내지 않고 앱에 맡긴다', () => {
    expect(buildUnattend(dark, 'app')).not.toContain('explorer.exe')
    expect(refreshesDesktop(dark)).toBe(true)
    expect(refreshesDesktop(base)).toBe(false)
  })
})

describe('수정된 ISO', () => {
  const all = { ...base, prefs: allPrefs, removeApps: builtInApps.map((a) => a.id) }
  const modified = { ...all, iso: { ...sampleIso, modified: true } }
  it('이미 바뀌었을 수 있는 구성 요소와 정책은 건드리지 않고 나머지는 적용한다', () => {
    const risky = /Remove-AppxProvisionedPackage|EdgeUpdate|OneDriveSetup|AllowNewsAndInterests|AllowTelemetry|AllowRecallEnablement|NoAutoRebootWithLoggedOnUsers/
    expect(buildUnattend(all, 'app')).toMatch(risky)
    const xml = buildUnattend(modified, 'app')
    expect(xml).not.toMatch(risky)
    expect(xml).toMatch(/HideFileExt[\s\S]*BypassNRO|BypassNRO[\s\S]*HideFileExt/)
    expect(xml).toContain('MosinTools-setup.exe')
  })
})

describe('Edge와 관리자 권한', () => {
  const on = { ...base, prefs: { ...base.prefs, blockEdge: true, disableUac: true } }
  it('고르기 전에는 바꾸지 않는다', () => {
    expect(buildUnattend(base)).not.toMatch(/EnableLUA|EdgeUpdate/)
  })
  it('Edge를 지우고 막지만 앱이 쓰는 WebView2는 건드리지 않는다', () => {
    const xml = buildUnattend(on, 'app')
    expect(xml).toContain('DoNotUpdateToEdgeWithChromium')
    expect(xml).toContain('rd /s /q &quot;C:\\Program Files (x86)\\Microsoft\\Edge&quot;')
    expect(xml).not.toMatch(/EdgeWebView|F3017226|InstallDefault/)
  })
  it('UAC를 끈다', () => {
    expect(buildUnattend(on)).toMatch(/EnableLUA \/t REG_DWORD \/d 0/)
  })
})

describe('무인 설치 상태', () => {
  it('직접 해야 하는 일을 알려 준다', () => {
    expect(manualSteps(base)).toEqual([])
    expect(manualSteps({ ...base, account: 'microsoft' })).toContain('Microsoft 계정 로그인')
    expect(manualSteps({ ...base, password: 'x', autoLogon: false })).toEqual(['첫 로그인 비밀번호 입력'])
    expect(manualSteps({ ...base, unattended: false })).toContain('계정 만들기')
  })
  it('잘못된 값을 막는다', () => {
    expect(validateSettings(base)).toBeUndefined()
    expect(validateSettings({ ...base, accountName: 'Administrator' })).toBeTruthy()
    expect(validateSettings({ ...base, password: 'a', passwordConfirm: 'b' })).toBeTruthy()
    expect(validateSettings({ ...base, productKey: '1234' })).toBeTruthy()
    expect(validateSettings({ ...base, accountName: 'minji', pcName: 'MINJI' })).toBeTruthy()
    expect(validateSettings({ ...base, accountName: '', unattended: false })).toBeUndefined()
  })
  it('보안을 낮추거나 기본 앱을 빼는 설정은 사용자가 켜기 전에는 꺼져 있다', () => {
    expect(defaultPrefs.preventEncryption).toBe(false)
    expect(defaultPrefs.bypassRequirements).toBe(false)
    expect(defaultPrefs.disableUac).toBe(false)
    expect(defaultPrefs.blockEdge).toBe(false)
  })
})
