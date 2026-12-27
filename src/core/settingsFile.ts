import { getLang, t } from '../i18n'
import { apps } from '../data/catalog'
import { builtInApps, defaultConfigFor, driverModes, koreanKeyboards, locales, prefItems, timeZones } from '../data/prefs'
import type { SetupConfig } from '../types'
import { validateAccountName, validatePcName } from './validate'

export const SETTINGS_FILE_NAME = 'mosintools-settings.json'
const APP = 'MosinTools'
const VERSION = 1

/** 파일에 남기는 값. 비밀번호와 제품 키, PC마다 다른 ISO와 디스크 선택은 넣지 않는다. */
const savedKeys = [
  'unattended',
  'account',
  'accountName',
  'autoLogon',
  'pcName',
  'timeZone',
  'region',
  'keyboard',
  'koreanKeyboard',
  'prefs',
  'removeApps',
  'appIds',
  'driverMode',
] as const

export type SavedSettings = Pick<SetupConfig, (typeof savedKeys)[number]>

export function writeSettings(config: SetupConfig): string {
  const settings = Object.fromEntries(savedKeys.map((key) => [key, config[key]]))
  return `${JSON.stringify({ app: APP, version: VERSION, settings }, null, 2)}\n`
}

type Json = Record<string, unknown>
const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value)

/**
 * 다른 사람이 만든 파일일 수 있으므로 아는 값만 옮기고 나머지는 기본값을 쓴다.
 * missingApps는 이 버전의 목록에 없어 뺀 앱의 수다.
 */
export function readSettings(text: string): { settings: SavedSettings; missingApps: number } {
  let file: unknown
  try {
    file = JSON.parse(text.replace(/^\uFEFF/, ''))
  } catch {
    file = undefined
  }
  if (!isObject(file) || file.app !== APP || !isObject(file.settings) || typeof file.version !== 'number') {
    throw new Error(t('MosinTools에서 저장한 설정 파일이 아닙니다.'))
  }
  if (file.version > VERSION) {
    throw new Error(t('더 새로운 MosinTools에서 저장한 파일입니다. 앱을 업데이트한 뒤 다시 불러와 주세요.'))
  }
  const from = file.settings
  const defaultConfig = defaultConfigFor(getLang())
  const flag = (key: 'unattended' | 'autoLogon') =>
    typeof from[key] === 'boolean' ? (from[key] as boolean) : defaultConfig[key]
  const words = (key: 'accountName' | 'pcName') => (typeof from[key] === 'string' ? (from[key] as string).trim() : '')
  const pick = <T extends string>(value: unknown, allowed: T[], fallback: T): T =>
    allowed.find((item) => item === value) ?? fallback
  const ids = (value: unknown) =>
    Array.isArray(value) ? [...new Set(value.filter((id): id is string => typeof id === 'string'))] : []

  const account = pick(from.account, ['local', 'microsoft'], defaultConfig.account)
  const name = words('accountName')
  const accountName = validateAccountName({ account: 'local', accountName: name }) ? defaultConfig.accountName : name
  const pcName = words('pcName')
  const prefs = isObject(from.prefs) ? from.prefs : {}
  const appIds = ids(from.appIds)
  const known = appIds.filter((id) => apps.some((app) => app.id === id))
  const languages = locales.map((l) => l.value)

  return {
    settings: {
      unattended: flag('unattended'),
      account,
      accountName,
      autoLogon: flag('autoLogon'),
      pcName: validatePcName(pcName, accountName) ? '' : pcName,
      timeZone: pick(from.timeZone, timeZones.map((t) => t.value), defaultConfig.timeZone),
      region: pick(from.region, languages, defaultConfig.region),
      keyboard: pick(from.keyboard, languages, defaultConfig.keyboard),
      koreanKeyboard: pick(from.koreanKeyboard, koreanKeyboards.map((k) => k.value), defaultConfig.koreanKeyboard),
      prefs: Object.fromEntries(
        prefItems.map(({ key }) => [key, typeof prefs[key] === 'boolean' ? prefs[key] : defaultConfig.prefs[key]]),
      ) as SetupConfig['prefs'],
      removeApps: ids(from.removeApps).filter((id) => builtInApps.some((app) => app.id === id)),
      appIds: known,
      driverMode: pick(from.driverMode, driverModes.map((m) => m.id), defaultConfig.driverMode),
    },
    missingApps: appIds.length - known.length,
  }
}
